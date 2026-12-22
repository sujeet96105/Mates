import { createContext, useContext } from 'react';

export type TabId = 'home' | 'expenses' | 'pool' | 'balances' | 'borrow';

export interface Nav {
  goTo: (tab: TabId) => void;
  openAddExpense: () => void;
  openGroup: () => void;
  openProfile: () => void;
  openGuide: (topic?: string) => void;
}

const noop = () => {};
export const NavContext = createContext<Nav>({ goTo: noop, openAddExpense: noop, openGroup: noop, openProfile: noop, openGuide: noop });
export const useNav = () => useContext(NavContext);
