// Dungeon Forge - standalone Windows game launcher.
//
// This small native Win32 executable is the front half of every game exported
// by Dungeon Forge. The exporter appends the game's payload archive (a
// store-only ZIP) and a 28-byte trailer to this file. At launch the launcher
// reads its own trailer, parses the ZIP central directory, starts a loopback
// HTTP server for the bundled HTML5/Phaser runtime and opens it in a borderless
// application window using the Microsoft Edge (or Chrome) already installed on
// Windows. Save files and settings are stored as JSON files under
// %LOCALAPPDATA%\DungeonForgeGames\<Game Name> so no administrator rights are
// needed and nothing is ever written into Program Files.
//
// Command-line test modes used by CI:
//   --selftest <result-file>            start the server, test HTTP + save API,
//                                       write OK/FAIL lines and exit 0 / 1
//   --serve-only <port-file> <quit-file> start the server, write its port, wait
//                                       until the quit file appears, exit 0

#define _CRT_SECURE_NO_WARNINGS
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <shellapi.h>
#include <shlobj.h>
#include <io.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>
#include <stdint.h>

#pragma comment(lib, "ws2_32.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "gdi32.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "advapi32.lib")

#define TRAILER_SIZE 28
#define MAX_ENTRIES 2048
#define MAX_NAME_LEN 512
#define MAX_REQUEST_SIZE (2 * 1024 * 1024)
#define MAX_LOAD_SIZE (32 * 1024 * 1024)

typedef struct {
    char name[MAX_NAME_LEN];
    uint64_t dataOffset;
    uint32_t size;
    uint32_t crc;
} ZipEntry;

static ZipEntry* g_entries = NULL;
static int g_entryCount = 0;
static HANDLE g_file = INVALID_HANDLE_VALUE;
static uint64_t g_zipOffset = 0;
static uint64_t g_zipSize = 0;
static SOCKET g_listen = INVALID_SOCKET;
static HANDLE g_serverThread = NULL;
static volatile LONG g_stop = 0;
static HANDLE g_quitEvent = NULL;
static wchar_t g_dataDir[1024];
static wchar_t g_profileDir[1024];
static wchar_t g_appDir[1024];
static int g_port = 0;
static char g_appDataUtf8[2048];

// --- Small byte helpers ------------------------------------------------------

static uint16_t rd16(const unsigned char* p) {
    return (uint16_t)(p[0] | ((uint16_t)p[1] << 8));
}

static uint32_t rd32(const unsigned char* p) {
    return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
}

static uint64_t rd64(const unsigned char* p) {
    uint64_t v = 0;
    int i;
    for (i = 7; i >= 0; i--) v = (v << 8) | (uint64_t)p[i];
    return v;
}

static int readAt(HANDLE h, uint64_t off, void* buf, DWORD len) {
    LARGE_INTEGER li;
    DWORD got = 0;
    li.QuadPart = (LONGLONG)off;
    if (!SetFilePointerEx(h, li, NULL, FILE_BEGIN)) return 0;
    if (!ReadFile(h, buf, len, &got, NULL)) return 0;
    return got == len;
}

static int utf8ToWide(const char* src, wchar_t* dst, int cap) {
    int n = MultiByteToWideChar(CP_UTF8, 0, src, -1, dst, cap);
    if (n <= 0) {
        dst[0] = 0;
        return 0;
    }
    return 1;
}

static int wideToUtf8(const wchar_t* src, char* dst, int cap) {
    int n = WideCharToMultiByte(CP_UTF8, 0, src, -1, dst, cap, NULL, NULL);
    if (n <= 0) {
        dst[0] = 0;
        return 0;
    }
    return 1;
}

// --- Application data folders ------------------------------------------------

static void sanitizeFileStem(const wchar_t* input, wchar_t* out, int cap) {
    int i = 0;
    int j = 0;
    int end;
    if (!input || !*input) {
        wcsncpy_s(out, cap, L"Dungeon Game", _TRUNCATE);
        return;
    }
    while (input[i] && j < cap - 1) {
        wchar_t c = input[i++];
        if (c < 32 || wcschr(L"<>:\"/\\|?*", c)) c = L'_';
        out[j++] = c;
    }
    out[j] = 0;
    end = j;
    while (end > 0 && (out[end - 1] == L' ' || out[end - 1] == L'.')) {
        out[end - 1] = 0;
        end--;
    }
    if (out[0] == 0) wcsncpy_s(out, cap, L"Dungeon Game", _TRUNCATE);
}

static int prepareAppDirectories(void) {
    wchar_t localAppData[MAX_PATH];
    wchar_t selfPath[MAX_PATH];
    wchar_t exeName[MAX_PATH];
    wchar_t stem[128];
    wchar_t* slash;
    wchar_t* dot;
    wchar_t gamesDir[1024];
    wchar_t dataDir[1024];
    wchar_t profileDir[1024];
    int rc;

    if (SHGetFolderPathW(NULL, CSIDL_LOCAL_APPDATA | CSIDL_FLAG_CREATE, NULL, 0, localAppData) != S_OK) {
        wcsncpy_s(localAppData, _countof(localAppData), L".", _TRUNCATE);
    }
    if (GetModuleFileNameW(NULL, selfPath, MAX_PATH) == 0) {
        wcsncpy_s(selfPath, _countof(selfPath), L"Dungeon Game.exe", _TRUNCATE);
    }
    slash = wcsrchr(selfPath, L'\\');
    wcsncpy_s(exeName, _countof(exeName), slash ? slash + 1 : selfPath, _TRUNCATE);
    dot = wcsrchr(exeName, L'.');
    if (dot && dot != exeName) *dot = 0;
    sanitizeFileStem(exeName, stem, 128);

    swprintf_s(gamesDir, _countof(gamesDir), L"%s\\DungeonForgeGames", localAppData);
    swprintf_s(g_appDir, _countof(g_appDir), L"%s\\%s", gamesDir, stem);
    swprintf_s(dataDir, _countof(dataDir), L"%s\\data", g_appDir);
    swprintf_s(profileDir, _countof(profileDir), L"%s\\profile", g_appDir);
    wcsncpy_s(g_dataDir, _countof(g_dataDir), dataDir, _TRUNCATE);
    wcsncpy_s(g_profileDir, _countof(g_profileDir), profileDir, _TRUNCATE);

    rc = SHCreateDirectoryExW(NULL, g_appDir, NULL);
    if (rc != ERROR_SUCCESS && rc != ERROR_ALREADY_EXISTS && rc != ERROR_FILE_EXISTS) return 0;
    rc = SHCreateDirectoryExW(NULL, g_dataDir, NULL);
    if (rc != ERROR_SUCCESS && rc != ERROR_ALREADY_EXISTS && rc != ERROR_FILE_EXISTS) return 0;
    rc = SHCreateDirectoryExW(NULL, g_profileDir, NULL);
    if (rc != ERROR_SUCCESS && rc != ERROR_ALREADY_EXISTS && rc != ERROR_FILE_EXISTS) return 0;
    wideToUtf8(g_dataDir, g_appDataUtf8, (int)sizeof(g_appDataUtf8));
    return 1;
}

// --- Zip archive embedded in our own executable ------------------------------

static int parseArchive(const wchar_t* selfPath, wchar_t* errBuf, int errCap) {
    LARGE_INTEGER fileSize;
    unsigned char trailer[TRAILER_SIZE];
    unsigned char* eocd = NULL;
    unsigned char* cd = NULL;
    unsigned char localHeader[30];
    unsigned char* p;
    uint32_t cdSize;
    uint32_t cdOffset;
    int i;
    int cap;

    g_file = CreateFileW(selfPath, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                         NULL, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);
    if (g_file == INVALID_HANDLE_VALUE) {
        swprintf_s(errBuf, errCap, L"Could not open the game executable.");
        return 0;
    }
    if (!GetFileSizeEx(g_file, &fileSize) || fileSize.QuadPart < TRAILER_SIZE) {
        swprintf_s(errBuf, errCap, L"The game executable is too small to contain a game.");
        return 0;
    }
    if (!readAt(g_file, (uint64_t)fileSize.QuadPart - TRAILER_SIZE, trailer, TRAILER_SIZE)) {
        swprintf_s(errBuf, errCap, L"Could not read the game payload trailer.");
        return 0;
    }
    if (memcmp(trailer, "DFGEXE01", 8) != 0) {
        swprintf_s(errBuf, errCap, L"This EXE does not contain a Dungeon Forge game payload.");
        return 0;
    }
    g_zipOffset = rd64(trailer + 8);
    g_zipSize = rd64(trailer + 16);
    if (g_zipOffset + g_zipSize + TRAILER_SIZE != (uint64_t)fileSize.QuadPart || g_zipSize < 22) {
        swprintf_s(errBuf, errCap, L"The game payload size is invalid.");
        return 0;
    }

    eocd = (unsigned char*)malloc(22);
    if (!eocd) {
        swprintf_s(errBuf, errCap, L"Out of memory.");
        return 0;
    }
    if (!readAt(g_file, g_zipOffset + g_zipSize - 22, eocd, 22) || rd32(eocd) != 0x06054b50u) {
        free(eocd);
        swprintf_s(errBuf, errCap, L"The game payload archive is not a valid ZIP.");
        return 0;
    }
    g_entryCount = (int)rd16(eocd + 10);
    cdSize = rd32(eocd + 12);
    cdOffset = rd32(eocd + 16);
    free(eocd);
    if (g_entryCount <= 0 || g_entryCount > MAX_ENTRIES || cdSize == 0 || cdSize > 32u * 1024u * 1024u) {
        swprintf_s(errBuf, errCap, L"The game payload archive index is invalid.");
        return 0;
    }
    cd = (unsigned char*)malloc(cdSize);
    if (!cd) {
        swprintf_s(errBuf, errCap, L"Out of memory.");
        return 0;
    }
    if (!readAt(g_file, g_zipOffset + cdOffset, cd, cdSize)) {
        free(cd);
        swprintf_s(errBuf, errCap, L"Could not read the game payload index.");
        return 0;
    }
    g_entries = (ZipEntry*)calloc((size_t)g_entryCount, sizeof(ZipEntry));
    if (!g_entries) {
        free(cd);
        swprintf_s(errBuf, errCap, L"Out of memory.");
        return 0;
    }

    p = cd;
    cap = 0;
    for (i = 0; i < g_entryCount; i++) {
        uint32_t method;
        uint32_t compSize;
        uint32_t uncompSize;
        uint32_t crc;
        uint16_t nameLen;
        uint16_t extraLen;
        uint16_t commentLen;
        uint32_t localOffset;
        uint16_t lNameLen;
        uint16_t lExtraLen;
        uint64_t dataOffset;
        if ((unsigned char*)p + 46 > cd + cdSize || rd32(p) != 0x02014b50u) break;
        method = rd16(p + 10);
        crc = rd32(p + 16);
        compSize = rd32(p + 20);
        uncompSize = rd32(p + 24);
        nameLen = rd16(p + 28);
        extraLen = rd16(p + 30);
        commentLen = rd16(p + 32);
        localOffset = rd32(p + 42);
        if ((unsigned char*)p + 46 + nameLen + extraLen + commentLen > cd + cdSize) break;
        if (method != 0 || nameLen == 0 || nameLen >= MAX_NAME_LEN) {
            p += 46 + nameLen + extraLen + commentLen;
            continue;
        }
        if (!readAt(g_file, g_zipOffset + localOffset, localHeader, 30) || rd32(localHeader) != 0x04034b50u) break;
        lNameLen = rd16(localHeader + 26);
        lExtraLen = rd16(localHeader + 28);
        dataOffset = g_zipOffset + (uint64_t)localOffset + 30 + lNameLen + lExtraLen;
        if (dataOffset + compSize > g_zipOffset + g_zipSize || compSize != uncompSize) {
            p += 46 + nameLen + extraLen + commentLen;
            continue;
        }
        memcpy(g_entries[cap].name, p + 46, nameLen);
        g_entries[cap].name[nameLen] = 0;
        g_entries[cap].dataOffset = dataOffset;
        g_entries[cap].size = uncompSize;
        g_entries[cap].crc = crc;
        cap++;
        p += 46 + nameLen + extraLen + commentLen;
    }
    free(cd);
    g_entryCount = cap;
    if (g_entryCount <= 0) {
        swprintf_s(errBuf, errCap, L"The game payload archive contains no files.");
        return 0;
    }
    return 1;
}

static ZipEntry* findEntry(const char* path) {
    int i;
    for (i = 0; i < g_entryCount; i++) {
        if (strcmp(g_entries[i].name, path) == 0) return &g_entries[i];
    }
    return NULL;
}

static const char* mimeFor(const char* path) {
    const char* dot = strrchr(path, '.');
    if (!dot) return "application/octet-stream";
    if (_stricmp(dot, ".html") == 0 || _stricmp(dot, ".htm") == 0) return "text/html; charset=utf-8";
    if (_stricmp(dot, ".js") == 0 || _stricmp(dot, ".mjs") == 0) return "text/javascript; charset=utf-8";
    if (_stricmp(dot, ".css") == 0) return "text/css; charset=utf-8";
    if (_stricmp(dot, ".json") == 0) return "application/json; charset=utf-8";
    if (_stricmp(dot, ".png") == 0) return "image/png";
    if (_stricmp(dot, ".jpg") == 0 || _stricmp(dot, ".jpeg") == 0) return "image/jpeg";
    if (_stricmp(dot, ".gif") == 0) return "image/gif";
    if (_stricmp(dot, ".webp") == 0) return "image/webp";
    if (_stricmp(dot, ".svg") == 0) return "image/svg+xml";
    if (_stricmp(dot, ".ico") == 0) return "image/x-icon";
    if (_stricmp(dot, ".wav") == 0) return "audio/wav";
    if (_stricmp(dot, ".mp3") == 0) return "audio/mpeg";
    if (_stricmp(dot, ".ogg") == 0) return "audio/ogg";
    if (_stricmp(dot, ".txt") == 0 || _stricmp(dot, ".md") == 0) return "text/plain; charset=utf-8";
    if (_stricmp(dot, ".wasm") == 0) return "application/wasm";
    return "application/octet-stream";
}

// --- HTTP plumbing -----------------------------------------------------------

static int sendAll(SOCKET s, const char* data, int len) {
    int sent = 0;
    while (sent < len) {
        int n = send(s, data + sent, len - sent, 0);
        if (n <= 0) return 0;
        sent += n;
    }
    return 1;
}

static int sendResponseHeaders(SOCKET s, int status, const char* statusText, const char* contentType,
                               uint64_t contentLength) {
    char header[1024];
    int len = _snprintf_s(header, sizeof(header), _TRUNCATE,
                          "HTTP/1.1 %d %s\r\nContent-Type: %s\r\nContent-Length: %llu\r\n"
                          "Cache-Control: no-cache\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\n\r\n",
                          status, statusText, contentType, (unsigned long long)contentLength);
    if (len <= 0) return 0;
    return sendAll(s, header, len);
}

static int sendBody(SOCKET s, const char* body, int len) {
    if (len <= 0) return 1;
    return sendAll(s, body, len);
}

static void sendTextResponse(SOCKET s, int status, const char* statusText, const char* contentType,
                             const char* body, int headOnly) {
    int len = (int)strlen(body);
    sendResponseHeaders(s, status, statusText, contentType, (uint64_t)len);
    if (!headOnly) sendBody(s, body, len);
}

static void sendFileEntry(SOCKET s, ZipEntry* entry, int headOnly) {
    unsigned char* buf;
    uint32_t remaining;
    uint64_t pos;
    if (!entry) {
        sendTextResponse(s, 404, "Not Found", "text/plain; charset=utf-8", "Not found", headOnly);
        return;
    }
    if (!sendResponseHeaders(s, 200, "OK", mimeFor(entry->name), entry->size)) return;
    if (headOnly) return;
    buf = (unsigned char*)malloc(65536);
    if (!buf) return;
    remaining = entry->size;
    pos = entry->dataOffset;
    while (remaining > 0) {
        DWORD chunk = remaining > 65536 ? 65536 : remaining;
        if (!readAt(g_file, pos, buf, chunk)) break;
        if (!sendAll(s, (const char*)buf, (int)chunk)) break;
        pos += chunk;
        remaining -= chunk;
    }
    free(buf);
}

static void urlDecode(char* text) {
    char* r = text;
    char* w = text;
    while (*r) {
        if (*r == '%' && r[1] && r[2]) {
            int hi = r[1];
            int lo = r[2];
            int a = (hi >= '0' && hi <= '9') ? hi - '0' : (hi >= 'a' && hi <= 'f') ? hi - 'a' + 10 : (hi >= 'A' && hi <= 'F') ? hi - 'A' + 10 : -1;
            int b = (lo >= '0' && lo <= '9') ? lo - '0' : (lo >= 'a' && lo <= 'f') ? lo - 'a' + 10 : (lo >= 'A' && lo <= 'F') ? lo - 'A' + 10 : -1;
            if (a >= 0 && b >= 0) {
                *w++ = (char)((a << 4) | b);
                r += 3;
                continue;
            }
        }
        if (*r == '+') {
            *w++ = ' ';
            r++;
            continue;
        }
        *w++ = *r++;
    }
    *w = 0;
}

static int queryValue(const char* query, const char* name, char* out, int cap) {
    size_t nameLen = strlen(name);
    const char* p = query;
    while (p && *p) {
        const char* amp = strchr(p, '&');
        size_t segLen = amp ? (size_t)(amp - p) : strlen(p);
        if (segLen > nameLen && strncmp(p, name, nameLen) == 0 && p[nameLen] == '=') {
            size_t valLen = segLen - nameLen - 1;
            if (valLen >= (size_t)cap) valLen = (size_t)cap - 1;
            memcpy(out, p + nameLen + 1, valLen);
            out[valLen] = 0;
            urlDecode(out);
            return 1;
        }
        if (!amp) break;
        p = amp + 1;
    }
    out[0] = 0;
    return 0;
}

static int validKey(const char* key) {
    size_t i;
    size_t len = strlen(key);
    if (len == 0 || len > 64) return 0;
    for (i = 0; i < len; i++) {
        char c = key[i];
        int ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_';
        if (!ok) return 0;
    }
    return 1;
}

static int dataFilePath(const char* key, wchar_t* out, int cap) {
    wchar_t wkey[128];
    if (!validKey(key)) return 0;
    if (!utf8ToWide(key, wkey, (int)_countof(wkey))) return 0;
    swprintf_s(out, cap, L"%s\\%s.json", g_dataDir, wkey);
    return 1;
}

static int appendJsonEscaped(char* out, int cap, int pos, const char* text) {
    const char* p = text;
    while (*p && pos < cap - 8) {
        unsigned char c = (unsigned char)*p++;
        if (c == '\\' || c == '"') {
            out[pos++] = '\\';
            out[pos++] = (char)c;
        } else if (c == '\n') {
            out[pos++] = '\\';
            out[pos++] = 'n';
        } else if (c == '\r') {
            out[pos++] = '\\';
            out[pos++] = 'r';
        } else if (c < 32) {
            pos += _snprintf_s(out + pos, (size_t)(cap - pos), _TRUNCATE, "\\u%04x", c);
        } else {
            out[pos++] = (char)c;
        }
    }
    out[pos] = 0;
    return pos;
}

static void handleApi(SOCKET s, const char* method, char* path, char* query, const char* body, int bodyLen) {
    char key[128];
    wchar_t wpath[1200];
    if (strcmp(path, "/__api/ping") == 0) {
        char json[3072];
        int pos = 0;
        pos += _snprintf_s(json + pos, sizeof(json) - (size_t)pos, _TRUNCATE,
                           "{\"native\":true,\"version\":1,\"name\":\"DungeonForgeLauncher\",\"appData\":\"");
        appendJsonEscaped(json, (int)sizeof(json), pos, g_appDataUtf8);
        strncat_s(json, sizeof(json), "\"}", _TRUNCATE);
        sendTextResponse(s, 200, "OK", "application/json; charset=utf-8", json, 0);
        return;
    }
    if (strcmp(path, "/__api/quit") == 0) {
        sendTextResponse(s, 200, "OK", "application/json; charset=utf-8", "{\"ok\":true}", 0);
        if (g_quitEvent) SetEvent(g_quitEvent);
        return;
    }
    queryValue(query, "key", key, (int)sizeof(key));
    if (!validKey(key)) {
        sendTextResponse(s, 400, "Bad Request", "application/json; charset=utf-8", "{\"ok\":false,\"error\":\"bad key\"}", 0);
        return;
    }
    if (!dataFilePath(key, wpath, (int)_countof(wpath))) {
        sendTextResponse(s, 400, "Bad Request", "application/json; charset=utf-8", "{\"ok\":false,\"error\":\"bad key\"}", 0);
        return;
    }

    if (strcmp(path, "/__api/load") == 0) {
        HANDLE h = CreateFileW(wpath, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, NULL, OPEN_EXISTING,
                               FILE_ATTRIBUTE_NORMAL, NULL);
        LARGE_INTEGER sz;
        char* data;
        DWORD got = 0;
        if (h == INVALID_HANDLE_VALUE) {
            sendTextResponse(s, 404, "Not Found", "application/json; charset=utf-8", "{\"ok\":false,\"error\":\"not found\"}", 0);
            return;
        }
        if (!GetFileSizeEx(h, &sz) || sz.QuadPart < 0 || sz.QuadPart > MAX_LOAD_SIZE) {
            CloseHandle(h);
            sendTextResponse(s, 500, "Internal Server Error", "application/json; charset=utf-8", "{\"ok\":false}", 0);
            return;
        }
        data = (char*)malloc((size_t)sz.QuadPart + 1);
        if (!data) {
            CloseHandle(h);
            sendTextResponse(s, 500, "Internal Server Error", "application/json; charset=utf-8", "{\"ok\":false}", 0);
            return;
        }
        if (sz.QuadPart > 0 && (!ReadFile(h, data, (DWORD)sz.QuadPart, &got, NULL) || got != (DWORD)sz.QuadPart)) {
            free(data);
            CloseHandle(h);
            sendTextResponse(s, 500, "Internal Server Error", "application/json; charset=utf-8", "{\"ok\":false}", 0);
            return;
        }
        CloseHandle(h);
        sendResponseHeaders(s, 200, "OK", "application/json; charset=utf-8", (uint64_t)sz.QuadPart);
        if (sz.QuadPart > 0) sendBody(s, data, (int)sz.QuadPart);
        free(data);
        return;
    }

    if (strcmp(path, "/__api/save") == 0) {
        wchar_t tmpPath[1300];
        HANDLE h;
        DWORD written = 0;
        int ok;
        if (strcmp(method, "POST") != 0) {
            sendTextResponse(s, 405, "Method Not Allowed", "application/json; charset=utf-8", "{\"ok\":false}", 0);
            return;
        }
        swprintf_s(tmpPath, _countof(tmpPath), L"%s.tmp", wpath);
        h = CreateFileW(tmpPath, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
        if (h == INVALID_HANDLE_VALUE) {
            sendTextResponse(s, 500, "Internal Server Error", "application/json; charset=utf-8", "{\"ok\":false,\"error\":\"write failed\"}", 0);
            return;
        }
        ok = 1;
        if (bodyLen > 0) {
            if (!WriteFile(h, body, (DWORD)bodyLen, &written, NULL) || written != (DWORD)bodyLen) ok = 0;
        }
        CloseHandle(h);
        if (!ok || !MoveFileExW(tmpPath, wpath, MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
            DeleteFileW(tmpPath);
            sendTextResponse(s, 500, "Internal Server Error", "application/json; charset=utf-8", "{\"ok\":false,\"error\":\"write failed\"}", 0);
            return;
        }
        sendTextResponse(s, 200, "OK", "application/json; charset=utf-8", "{\"ok\":true}", 0);
        return;
    }

    if (strcmp(path, "/__api/delete") == 0) {
        DeleteFileW(wpath);
        sendTextResponse(s, 200, "OK", "application/json; charset=utf-8", "{\"ok\":true}", 0);
        return;
    }

    sendTextResponse(s, 404, "Not Found", "application/json; charset=utf-8", "{\"ok\":false}", 0);
}

static void serveConnection(SOCKET client) {
    char buffer[16384];
    int used = 0;
    int headerEnd = -1;
    char method[16];
    char pathQuery[2048];
    char path[1024];
    char query[1024];
    char* body = NULL;
    int contentLength = 0;
    int bodyLen = 0;
    DWORD timeout = 5000;
    int k;
    int headOnly = 0;
    ZipEntry* entry;
    char* split;

    setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, (const char*)&timeout, sizeof(timeout));
    setsockopt(client, SOL_SOCKET, SO_SNDTIMEO, (const char*)&timeout, sizeof(timeout));

    while (used < (int)sizeof(buffer) - 1) {
        int n = recv(client, buffer + used, (int)sizeof(buffer) - 1 - used, 0);
        if (n <= 0) break;
        used += n;
        buffer[used] = 0;
        {
            char* end = strstr(buffer, "\r\n\r\n");
            if (end) {
                headerEnd = (int)(end - buffer) + 4;
                break;
            }
        }
    }
    if (headerEnd < 0) return;
    buffer[used] = 0;

    // Parse request line: METHOD SP PATH SP VERSION
    {
        char* lineEnd = strstr(buffer, "\r\n");
        char* sp1;
        char* sp2;
        if (!lineEnd) return;
        *lineEnd = 0;
        sp1 = strchr(buffer, ' ');
        if (!sp1) return;
        *sp1 = 0;
        sp2 = strchr(sp1 + 1, ' ');
        if (sp2) *sp2 = 0;
        _snprintf_s(method, sizeof(method), _TRUNCATE, "%s", buffer);
        _snprintf_s(pathQuery, sizeof(pathQuery), _TRUNCATE, "%s", sp1 + 1);
        *lineEnd = '\r';
    }

    // Content-Length header (case-insensitive).
    {
        char* headers = strstr(buffer, "\r\n");
        char* p;
        if (headers) {
            headers += 2;
            p = headers;
            while (p && *p) {
                char* lineEnd = strstr(p, "\r\n");
                if (!lineEnd || lineEnd == p) break;
                if (_strnicmp(p, "Content-Length:", 15) == 0) {
                    contentLength = atoi(p + 15);
                    if (contentLength < 0) contentLength = 0;
                    if (contentLength > MAX_REQUEST_SIZE) contentLength = MAX_REQUEST_SIZE;
                }
                p = lineEnd + 2;
            }
        }
    }

    if (contentLength > 0) {
        body = (char*)malloc((size_t)contentLength + 1);
        if (!body) return;
        bodyLen = used - headerEnd;
        if (bodyLen > contentLength) bodyLen = contentLength;
        if (bodyLen > 0) memcpy(body, buffer + headerEnd, (size_t)bodyLen);
        while (bodyLen < contentLength) {
            int n = recv(client, body + bodyLen, contentLength - bodyLen, 0);
            if (n <= 0) break;
            bodyLen += n;
        }
        body[bodyLen] = 0;
    }

    split = strchr(pathQuery, '?');
    if (split) {
        *split = 0;
        _snprintf_s(query, sizeof(query), _TRUNCATE, "%s", split + 1);
    } else {
        query[0] = 0;
    }
    _snprintf_s(path, sizeof(path), _TRUNCATE, "%s", pathQuery);

    if (strncmp(path, "/__api/", 7) == 0) {
        handleApi(client, method, path, query, body, bodyLen);
        if (body) free(body);
        return;
    }

    headOnly = _stricmp(method, "HEAD") == 0;
    if (_stricmp(method, "GET") != 0 && !headOnly) {
        sendTextResponse(client, 405, "Method Not Allowed", "text/plain; charset=utf-8", "Method not allowed", 0);
        if (body) free(body);
        return;
    }
    urlDecode(path);
    // Strip query leftover and leading slash.
    split = strchr(path, '?');
    if (split) *split = 0;
    {
        char* p = path;
        while (*p == '/') p++;
        if (*p == 0) {
            entry = findEntry("index.html");
        } else {
            entry = findEntry(p);
        }
    }
    if (!entry) {
        sendTextResponse(client, 404, "Not Found", "text/plain; charset=utf-8", "Not found", headOnly);
    } else {
        sendFileEntry(client, entry, headOnly);
    }
    if (body) free(body);
    (void)k;
}

static DWORD WINAPI serverThreadProc(LPVOID param) {
    (void)param;
    while (InterlockedCompareExchange(&g_stop, 0, 0) == 0) {
        SOCKET client = accept(g_listen, NULL, NULL);
        if (client == INVALID_SOCKET) {
            if (InterlockedCompareExchange(&g_stop, 0, 0) != 0) break;
            Sleep(10);
            continue;
        }
        serveConnection(client);
        closesocket(client);
    }
    return 0;
}

static int startServer(wchar_t* errBuf, int errCap) {
    WSADATA wsa;
    struct sockaddr_in addr;
    int addrLen = (int)sizeof(addr);
    if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) {
        wcsncpy_s(errBuf, errCap, L"Could not initialize networking.", _TRUNCATE);
        return 0;
    }
    g_listen = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (g_listen == INVALID_SOCKET) {
        swprintf_s(errBuf, errCap, L"Could not create a server socket.");
        return 0;
    }
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    addr.sin_port = 0;
    if (bind(g_listen, (struct sockaddr*)&addr, sizeof(addr)) != 0) {
        swprintf_s(errBuf, errCap, L"Could not bind the local game server.");
        return 0;
    }
    if (listen(g_listen, SOMAXCONN) != 0) {
        swprintf_s(errBuf, errCap, L"Could not listen for game connections.");
        return 0;
    }
    if (getsockname(g_listen, (struct sockaddr*)&addr, &addrLen) != 0) {
        swprintf_s(errBuf, errCap, L"Could not read the local game server port.");
        return 0;
    }
    g_port = (int)ntohs(addr.sin_port);
    g_serverThread = CreateThread(NULL, 0, serverThreadProc, NULL, 0, NULL);
    if (!g_serverThread) {
        swprintf_s(errBuf, errCap, L"Could not start the local game server thread.");
        return 0;
    }
    return 1;
}

static void stopServer(void) {
    InterlockedExchange(&g_stop, 1);
    if (g_listen != INVALID_SOCKET) {
        closesocket(g_listen);
        g_listen = INVALID_SOCKET;
    }
    if (g_serverThread) {
        WaitForSingleObject(g_serverThread, 2000);
        CloseHandle(g_serverThread);
        g_serverThread = NULL;
    }
    WSACleanup();
}

// --- Minimal HTTP client for --selftest --------------------------------------

static int testHttpRequest(int port, const char* method, const char* path, const char* body, int bodyLen,
                           int* outStatus, char* outBody, int outCap, int* outBodyLen, char* hdrCheck, int hdrCap) {
    SOCKET s;
    struct sockaddr_in addr;
    char req[4096];
    int reqLen;
    int total = 0;
    char* end;
    DWORD timeout = 5000;
    s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (s == INVALID_SOCKET) return 0;
    setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, (const char*)&timeout, sizeof(timeout));
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    addr.sin_port = htons((u_short)port);
    if (connect(s, (struct sockaddr*)&addr, sizeof(addr)) != 0) {
        closesocket(s);
        return 0;
    }
    reqLen = _snprintf_s(req, sizeof(req), _TRUNCATE,
                         "%s %s HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\nContent-Length: %d\r\n\r\n",
                         method, path, bodyLen);
    if (reqLen <= 0 || !sendAll(s, req, reqLen)) {
        closesocket(s);
        return 0;
    }
    if (body && bodyLen > 0 && !sendAll(s, body, bodyLen)) {
        closesocket(s);
        return 0;
    }
    while (total < outCap - 1) {
        int n = recv(s, outBody + total, outCap - 1 - total, 0);
        if (n <= 0) break;
        total += n;
    }
    closesocket(s);
    outBody[total] = 0;
    *outStatus = 0;
    if (strncmp(outBody, "HTTP/1.1 ", 9) == 0) *outStatus = atoi(outBody + 9);
    end = strstr(outBody, "\r\n\r\n");
    if (!end) return 0;
    if (hdrCheck && hdrCap > 0) {
        int hlen = (int)(end - outBody);
        if (hlen >= hdrCap) hlen = hdrCap - 1;
        memcpy(hdrCheck, outBody, (size_t)hlen);
        hdrCheck[hlen] = 0;
    }
    {
        int hdrLen = (int)(end - outBody) + 4;
        int blen = total - hdrLen;
        memmove(outBody, outBody + hdrLen, (size_t)blen);
        outBody[blen] = 0;
        *outBodyLen = blen;
    }
    return 1;
}

static int writeTextFileW(const wchar_t* path, const char* text) {
    HANDLE h = CreateFileW(path, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    DWORD written = 0;
    int ok;
    if (h == INVALID_HANDLE_VALUE) return 0;
    ok = WriteFile(h, text, (DWORD)strlen(text), &written, NULL);
    CloseHandle(h);
    return ok;
}

static int runSelfTest(const wchar_t* outPath) {
    static char resp[131072];
    char headers[2048];
    int status = 0;
    int blen = 0;
    char report[16384];
    int pos = 0;
    int ok = 1;
    int hlen = 0;
    int hok;

    pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "Dungeon Forge launcher self-test\n");

    hok = testHttpRequest(g_port, "GET", "/index.html", NULL, 0, &status, resp, (int)sizeof(resp), &blen, headers, (int)sizeof(headers));
    if (!hok || status != 200 || strstr(resp, "DF-TEST-INDEX") == NULL) {
        ok = 0;
        pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "FAIL index.html status=%d\n", status);
    } else {
        pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "OK index.html served\n");
    }

    hok = testHttpRequest(g_port, "GET", "/app.js", NULL, 0, &status, resp, (int)sizeof(resp), &blen, headers, (int)sizeof(headers));
    if (!hok || status != 200 || strstr(resp, "DF-TEST-APP") == NULL || strstr(headers, "text/javascript") == NULL) {
        ok = 0;
        pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "FAIL app.js status=%d\n", status);
    } else {
        pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "OK app.js MIME is text/javascript\n");
    }

    hok = testHttpRequest(g_port, "GET", "/__api/ping", NULL, 0, &status, resp, (int)sizeof(resp), &blen, NULL, 0);
    if (!hok || status != 200 || strstr(resp, "\"native\":true") == NULL) {
        ok = 0;
        pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "FAIL ping status=%d\n", status);
    } else {
        pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "OK ping reports native launcher\n");
    }

    {
        const char* payload = "{\"value\":42}";
        hok = testHttpRequest(g_port, "POST", "/__api/save?key=selftest", payload, (int)strlen(payload), &status, resp, (int)sizeof(resp), &blen, NULL, 0);
        if (!hok || status != 200) {
            ok = 0;
            pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "FAIL save status=%d\n", status);
        } else {
            pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "OK save writes AppData file\n");
        }
        hlen = 0;
        hok = testHttpRequest(g_port, "GET", "/__api/load?key=selftest", NULL, 0, &status, resp, (int)sizeof(resp), &blen, NULL, 0);
        if (!hok || status != 200 || strcmp(resp, payload) != 0) {
            ok = 0;
            pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "FAIL load status=%d len=%d body=[%s]\n", status, blen, resp);
        } else {
            pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "OK load reads AppData file\n");
        }
        hok = testHttpRequest(g_port, "POST", "/__api/delete?key=selftest", "", 0, &status, resp, (int)sizeof(resp), &blen, NULL, 0);
        if (!hok || status != 200) {
            ok = 0;
            pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "FAIL delete status=%d\n", status);
        } else {
            pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "OK delete removes save file\n");
        }
        hok = testHttpRequest(g_port, "GET", "/__api/load?key=selftest", NULL, 0, &status, resp, (int)sizeof(resp), &blen, NULL, 0);
        if (!hok || status != 404) {
            ok = 0;
            pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "FAIL deleted save still readable status=%d\n", status);
        } else {
            pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, "OK deleted save is gone\n");
        }
    }

    pos += _snprintf_s(report + pos, sizeof(report) - (size_t)pos, _TRUNCATE, ok ? "RESULT: PASS\n" : "RESULT: FAIL\n");
    writeTextFileW(outPath, report);
    return ok;
}

static int runServeOnly(const wchar_t* portFile, const wchar_t* quitFile) {
    char portText[32];
    HANDLE h;
    DWORD written = 0;
    _snprintf_s(portText, sizeof(portText), _TRUNCATE, "%d\n", g_port);
    h = CreateFileW(portFile, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (h == INVALID_HANDLE_VALUE) return 1;
    WriteFile(h, portText, (DWORD)strlen(portText), &written, NULL);
    CloseHandle(h);
    while (GetFileAttributesW(quitFile) == INVALID_FILE_ATTRIBUTES) {
        Sleep(100);
    }
    return 0;
}

// --- Launching the browser app window ----------------------------------------

static int findBrowser(wchar_t* outPath, int cap) {
    const wchar_t* envs[] = {L"ProgramFiles(x86)", L"ProgramFiles", L"LOCALAPPDATA"};
    const wchar_t* suffixEdge = L"\\Microsoft\\Edge\\Application\\msedge.exe";
    const wchar_t* suffixChrome = L"\\Google\\Chrome\\Application\\chrome.exe";
    int e;
    int k;
    for (e = 0; e < 3; e++) {
        wchar_t base[MAX_PATH];
        DWORD n = GetEnvironmentVariableW(envs[e], base, MAX_PATH);
        if (n == 0 || n >= MAX_PATH) continue;
        for (k = 0; k < 2; k++) {
            wchar_t candidate[MAX_PATH * 2];
            const wchar_t* suffix = k == 0 ? suffixEdge : suffixChrome;
            swprintf_s(candidate, _countof(candidate), L"%s%s", base, suffix);
            if (_waccess(candidate, 0) == 0) {
                wcsncpy_s(outPath, cap, candidate, _TRUNCATE);
                return 1;
            }
        }
    }
    return 0;
}

static void launchGameWindow(void) {
    wchar_t browser[MAX_PATH];
    wchar_t url[512];
    wchar_t cmd[8192];
    STARTUPINFOW si;
    PROCESS_INFORMATION pi;
    swprintf_s(url, _countof(url), L"http://127.0.0.1:%d/index.html", g_port);
    if (findBrowser(browser, MAX_PATH)) {
        swprintf_s(cmd, _countof(cmd),
                   L"\"%s\" --app=%s --user-data-dir=\"%s\" --window-size=1280,800 --no-first-run "
                   L"--no-default-browser-check --disable-features=Translate,msEdgeTranslate "
                   L"--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling "
                   L"--disable-renderer-backgrounding --disable-backgrounding-occluded-windows",
                   browser, url, g_profileDir);
        memset(&si, 0, sizeof(si));
        memset(&pi, 0, sizeof(pi));
        si.cb = sizeof(si);
        if (CreateProcessW(browser, cmd, NULL, NULL, FALSE, 0, NULL, NULL, &si, &pi)) {
            HANDLE handles[2];
            DWORD waitResult;
            handles[0] = pi.hProcess;
            handles[1] = g_quitEvent;
            waitResult = WaitForMultipleObjects(2, handles, FALSE, INFINITE);
            if (waitResult == WAIT_OBJECT_0 + 1) {
                TerminateProcess(pi.hProcess, 0);
                WaitForSingleObject(pi.hProcess, 2000);
            }
            CloseHandle(pi.hThread);
            CloseHandle(pi.hProcess);
            return;
        }
    }
    // Fallback: open in the default browser and keep the server alive until the
    // player clicks OK on the small message box.
    ShellExecuteW(NULL, L"open", url, NULL, NULL, SW_SHOWNORMAL);
    MessageBoxW(NULL,
                L"Your game is running in your default web browser.\nClick OK when you are finished playing to close the local game server.",
                L"Dungeon Forge Game", MB_OK | MB_ICONINFORMATION);
}

// --- Entry point --------------------------------------------------------------

int WINAPI wWinMain(HINSTANCE hInstance, HINSTANCE hPrevInstance, PWSTR lpCmdLine, int nCmdShow) {
    wchar_t selfPath[MAX_PATH];
    wchar_t errBuf[1024];
    int argc = 0;
    LPWSTR* argv;
    int i;
    int mode = 0; // 0 = play, 1 = selftest, 2 = serve-only
    const wchar_t* arg1 = NULL;
    const wchar_t* arg2 = NULL;
    int result = 0;

    (void)hInstance;
    (void)hPrevInstance;
    (void)lpCmdLine;
    (void)nCmdShow;

    argv = CommandLineToArgvW(GetCommandLineW(), &argc);
    if (argv) {
        for (i = 1; i < argc; i++) {
            if (wcscmp(argv[i], L"--selftest") == 0 && i + 1 < argc) {
                mode = 1;
                arg1 = argv[++i];
            } else if (wcscmp(argv[i], L"--serve-only") == 0 && i + 2 < argc) {
                mode = 2;
                arg1 = argv[++i];
                arg2 = argv[++i];
            }
        }
    }

    if (GetModuleFileNameW(NULL, selfPath, MAX_PATH) == 0) {
        MessageBoxW(NULL, L"Could not locate the game executable.", L"Dungeon Forge Game", MB_OK | MB_ICONERROR);
        return 1;
    }
    if (!prepareAppDirectories()) {
        MessageBoxW(NULL, L"Could not create the game data folder in your user application data directory.",
                    L"Dungeon Forge Game", MB_OK | MB_ICONERROR);
        return 1;
    }
    if (!parseArchive(selfPath, errBuf, (int)_countof(errBuf))) {
        MessageBoxW(NULL, errBuf, L"Dungeon Forge Game", MB_OK | MB_ICONERROR);
        return 1;
    }
    g_quitEvent = CreateEventW(NULL, TRUE, FALSE, NULL);
    if (!startServer(errBuf, (int)_countof(errBuf))) {
        MessageBoxW(NULL, errBuf, L"Dungeon Forge Game", MB_OK | MB_ICONERROR);
        return 1;
    }

    if (mode == 1) {
        result = runSelfTest(arg1) ? 0 : 1;
    } else if (mode == 2) {
        result = runServeOnly(arg1, arg2);
    } else {
        launchGameWindow();
        result = 0;
    }

    stopServer();
    if (g_quitEvent) CloseHandle(g_quitEvent);
    if (g_entries) {
        free(g_entries);
        g_entries = NULL;
    }
    if (g_file != INVALID_HANDLE_VALUE) CloseHandle(g_file);
    if (argv) LocalFree(argv);
    return result;
}
