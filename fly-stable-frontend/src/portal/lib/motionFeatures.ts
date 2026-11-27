// Animation features (including layout animations) load after the first render, keeping the
// animation engine out of the initial bundle. Components use the lightweight `m` elements.
export { domMax as default } from 'motion/react';
