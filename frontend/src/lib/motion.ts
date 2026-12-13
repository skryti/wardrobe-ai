import type { Transition, Variants } from 'framer-motion';

/** Page / tab transition: cross-fade + subtle vertical slide. */
export const pageTransition: Transition = { duration: 0.35, ease: 'easeOut' };

export const pageVariants: Variants = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0, transition: pageTransition },
  exit: { opacity: 0, y: -12, transition: pageTransition },
};

/** Spread onto a motion element to get the standard page/tab transition. */
export const pageMotion = {
  variants: pageVariants,
  initial: 'initial',
  animate: 'animate',
  exit: 'exit',
} as const;

/** Container + item variants for staggered grids (cards, outfit boards). */
export const staggerContainer: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.04 } },
};

export const staggerItem: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.98 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.35, ease: 'easeOut' } },
};

/** Spring used by shared layoutId pill indicators (nav, filter tabs, segmented controls). */
export const pillSpring: Transition = { type: 'spring', stiffness: 420, damping: 34 };

/** Right-side drawer slide-over. */
export const drawerVariants: Variants = {
  hidden: { x: '100%' },
  show: { x: 0, transition: { type: 'spring', stiffness: 320, damping: 34 } },
  exit: { x: '100%', transition: { duration: 0.25, ease: 'easeIn' } },
};

export const backdropVariants: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { duration: 0.2 } },
  exit: { opacity: 0, transition: { duration: 0.2 } },
};
