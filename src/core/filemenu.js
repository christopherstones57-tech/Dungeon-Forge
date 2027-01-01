// Small desktop-style FILE menu mounted over the editor canvas:
// FILE > EXPORT GAME > WINDOWS EXE. It is used by the title screen and the
// level builder so the exporter is reachable from the menu bar as well as the
// Export button. Clicking outside or pressing Escape closes it.

export function mountFileMenu(scene, options = {}) {
  if (typeof document === 'undefined') return () => {};
  const onExport = options.onExport;
  const root = document.createElement('div');
  root.className = `file-menu${options.position === 'builder' ? ' builder-position' : ''}`;
  root.innerHTML = `
    <button type="button" class="file-menu-btn">FILE</button>
    <div class="file-menu-dropdown">
      <button type="button" class="file-menu-item has-sub" data-sub="export">
        <span>Export Game</span><span class="arrow">▸</span>
      </button>
      <div class="file-submenu">
        <button type="button" class="file-menu-item" data-action="windows-exe">WINDOWS EXE</button>
      </div>
    </div>`;
  document.body.appendChild(root);

  const btn = root.querySelector('.file-menu-btn');
  const exportItem = root.querySelector('[data-sub="export"]');
  const winItem = root.querySelector('[data-action="windows-exe"]');

  const close = () => root.classList.remove('open', 'sub-open');
  const openSub = () => root.classList.add('sub-open');

  const onBtn = (event) => {
    event.stopPropagation();
    const isOpen = root.classList.contains('open');
    if (isOpen) {
      close();
    } else {
      root.classList.add('open');
      openSub();
    }
  };
  const onExportHover = () => openSub();
  const onExportClick = (event) => {
    event.stopPropagation();
    openSub();
  };
  const onWinClick = (event) => {
    event.stopPropagation();
    close();
    if (typeof onExport === 'function') onExport();
  };
  const onDocPointer = (event) => {
    if (!root.contains(event.target)) close();
  };
  const onKey = (event) => {
    if (event.key === 'Escape') close();
  };

  btn.addEventListener('click', onBtn);
  exportItem.addEventListener('mouseenter', onExportHover);
  exportItem.addEventListener('click', onExportClick);
  winItem.addEventListener('click', onWinClick);
  document.addEventListener('pointerdown', onDocPointer, true);
  window.addEventListener('keydown', onKey);

  return () => {
    btn.removeEventListener('click', onBtn);
    exportItem.removeEventListener('mouseenter', onExportHover);
    exportItem.removeEventListener('click', onExportClick);
    winItem.removeEventListener('click', onWinClick);
    document.removeEventListener('pointerdown', onDocPointer, true);
    window.removeEventListener('keydown', onKey);
    if (root.parentNode) root.parentNode.removeChild(root);
  };
}
