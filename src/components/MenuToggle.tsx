import { useStore } from '../lib/store';
import { Icon } from './Icon';

/** Phones only: opens the side menu from the left of every section heading. */
export function MenuToggle() {
  const s = useStore();
  return (
    <button className="icon-btn back menu-btn" aria-label="Open menu" title="Menu" aria-haspopup="true" aria-expanded={s.pane === 'nav'} onClick={() => s.setPane('nav')}>
      <Icon name="menu" />
    </button>
  );
}
