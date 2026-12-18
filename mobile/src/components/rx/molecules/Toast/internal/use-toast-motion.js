import { useEffect, useRef } from "react";

import { useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import { useAnimation } from "../toast.animation";

/** How long to wait for a measurement before entering on the fallback height. */
const MEASURE_GRACE_MS = 100;

function useToastMotion({ toast, layout, actionMode }) {
  const { dir, targetY, targetScale, targetOpacity, enterDistance, measured } =
    layout;
  const { timing, spring } = useAnimation();

  const presence = useSharedValue(0);
  const ty = useSharedValue(targetY);
  const sc = useSharedValue(targetScale);
  const op = useSharedValue(targetOpacity);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const lockedAxis = useSharedValue(0);
  const swipeOrigin = useSharedValue(0);
  const armed = useSharedValue(0);
  const contentFade = useSharedValue(1);
  // Lives on the UI thread so a late measurement updates the travel distance
  // without rebuilding the animated style.
  const enterTravel = useSharedValue(enterDistance);

  useEffect(() => {
    enterTravel.value = enterDistance;
  }, [enterDistance, enterTravel]);

  /**
   * The entrance waits for the row's own height.
   *
   * Starting on mount meant sliding in from the 56px fallback and then re-aiming
   * the moment `onLayout` landed — a visible hitch, and the worse the busier the
   * JS thread, which is exactly when toasts are being spammed. The grace timer
   * covers the case where no measurement ever arrives.
   */
  const entered = useRef(false);
  useEffect(() => {
    if (entered.current || !measured) return;
    entered.current = true;
    presence.value = spring.glide(1);
  }, [measured, presence, spring]);

  useEffect(() => {
    if (entered.current) return;
    const id = setTimeout(() => {
      if (entered.current) return;
      entered.current = true;
      presence.value = spring.glide(1);
    }, MEASURE_GRACE_MS);
    return () => clearTimeout(id);
  }, [presence, spring]);

  const firstContent = useRef(true);
  useEffect(() => {
    if (firstContent.current) {
      firstContent.current = false;
      return;
    }
    contentFade.value = 0;
    contentFade.value = timing.normal(1);
  }, [
    toast.type,
    toast.title,
    toast.description,
    toast.icon,
    contentFade,
    timing,
  ]);

  useEffect(() => {
    ty.value = spring.glide(targetY);
    sc.value = spring.glide(targetScale);
    op.value = timing.normal(targetOpacity);
  }, [targetY, targetScale, targetOpacity, ty, sc, op, spring, timing]);

  const wrapperStyle = useAnimatedStyle(() => {
    const enter = 1 - presence.value;
    const enterY = -dir * enterTravel.value * enter;
    const travel = actionMode
      ? Math.abs(dragY.value)
      : Math.abs(dragX.value) + Math.abs(dragY.value);
    const swipeFade = 1 - Math.min(1, travel / 200);

    return {
      opacity: op.value * presence.value * swipeFade,
      transform: [
        { translateY: ty.value + enterY + dragY.value },
        { translateX: actionMode ? 0 : dragX.value },
        { scale: sc.value * (0.94 + 0.06 * presence.value) },
      ],
    };
  });

  const surfaceStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: actionMode ? dragX.value : 0 }],
  }));

  const contentFadeStyle = useAnimatedStyle(() => ({
    opacity: contentFade.value,
  }));

  return {
    presence,
    dragX,
    dragY,
    lockedAxis,
    swipeOrigin,
    armed,
    wrapperStyle,
    surfaceStyle,
    contentFadeStyle,
  };
}

export { useToastMotion };
