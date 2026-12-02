'use client';

// The menu button that sits in the sidebar, just right of the logo. MobileNav does the toggling.
export default function SideToggle() {
  return (
    <button type="button" className="hamb hamb-side" aria-label="Show or hide the menu" title="Show or hide the menu" onClick={() => window.dispatchEvent(new Event('eventrix:menu'))}>
      <span /><span /><span />
    </button>
  );
}
