// A "more" button with the actions that are not needed often.
import { useId, useRef } from 'react';
import { MoreIcon } from './Icons';

export interface MenuItem {
  text: string;
  onClick: () => void;
}

export function Menu({
  label,
  items,
  up = false,
}: {
  label: string;
  items: MenuItem[];
  /** Opens above the button, for one at the bottom of the screen. */
  up?: boolean;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  if (items.length === 0) return null;
  /** The browser draws it above everything, so it needs its place on the screen. */
  const place = () => {
    const at = button.current?.getBoundingClientRect();
    if (!at || !list.current) return;
    const { clientWidth, clientHeight } = document.documentElement;
    const { style } = list.current;
    style.right = `${clientWidth - at.right}px`;
    if (up) style.bottom = `${clientHeight - at.top + 4}px`;
    else style.top = `${at.bottom + 4}px`;
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className="icon-btn"
        aria-label={label}
        popoverTarget={id}
      >
        <MoreIcon />
      </button>
      <div
        ref={list}
        id={id}
        popover="auto"
        className="menu"
        onBeforeToggle={(e) => {
          if (e.newState === 'open') place();
        }}
      >
        {items.map(({ text, onClick }) => (
          <button
            key={text}
            type="button"
            onClick={() => {
              list.current?.hidePopover();
              onClick();
            }}
          >
            {text}
          </button>
        ))}
      </div>
    </>
  );
}
