import { useWindowDimensions } from 'react-native';

/** Little height (a phone held sideways, split screen): nothing may stay pinned besides the content. */
export const isShort = (height: number) => height < 480;

/** Changes live with rotation, folding and split screen. Sizes are in dp, so they mean the same on every screen. */
export function useLayout() {
  const { width, height } = useWindowDimensions();
  return {
    /** Tablets, open foldables and phones held sideways: the tabs go on the left. */
    wide: width >= 600,
    short: isShort(height),
  };
}
