import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useState, useRef, memo } from "react";
import { Animated, View } from "react-native";
import { Easing } from "react-native-reanimated";

import { SHIMMER_PRESETS } from "./const";

export const ShimmerEffect = memo(
  ({
    isLoading = true,
    shimmerColors,
    duration = 1500,
    className,
    style,
    variant = "shimmer",
    direction = "leftToRight",
    preset = "dark",
    opacity = 1,
    children,
  }) => {
    const [layout, setLayout] = useState(null);
    const shimmerAnim = useRef(new Animated.Value(0)).current;
    const pulseAnim = useRef(new Animated.Value(0.3)).current;
    const fadeAnim = useRef(new Animated.Value(0)).current;

    const theme = SHIMMER_PRESETS[preset] ?? SHIMMER_PRESETS.dark;

    const themeColors =
      shimmerColors && shimmerColors.length >= 2 ? shimmerColors : theme.colors;

    const backgroundColor = theme.backgroundColor;

    const onLayout = useCallback((e) => {
      setLayout(e.nativeEvent.layout);
    }, []);

    useEffect(() => {
      if (!layout) return;

      if (isLoading) {
        fadeAnim.setValue(0);

        if (variant === "shimmer") {
          shimmerAnim.setValue(0);
          Animated.loop(
            Animated.timing(shimmerAnim, {
              toValue: 1,
              duration,
              easing: Easing.linear,
              useNativeDriver: true,
            }),
          ).start();
        } else {
          Animated.loop(
            Animated.sequence([
              Animated.timing(pulseAnim, {
                toValue: 1,
                duration: duration / 2,
                easing: Easing.ease,
                useNativeDriver: true,
              }),
              Animated.timing(pulseAnim, {
                toValue: 0.3,
                duration: duration / 2,
                easing: Easing.ease,
                useNativeDriver: true,
              }),
            ]),
          ).start();
        }
      } else {
        shimmerAnim.stopAnimation();
        pulseAnim.stopAnimation();
        shimmerAnim.setValue(0);
        pulseAnim.setValue(0.3);

        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 400,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }).start();
      }

      return () => {
        shimmerAnim.stopAnimation();
        pulseAnim.stopAnimation();
      };
    }, [
      layout,
      isLoading,
      duration,
      variant,
      shimmerAnim,
      pulseAnim,
      fadeAnim,
    ]);

    const getWaveWidth = () => {
      if (!layout) return 0;
      if (direction === "leftToRight" || direction === "rightToLeft") {
        return layout.width * 0.5;
      }
      return layout.height * 0.5;
    };

    const waveWidth = getWaveWidth();

    const getTransform = () => {
      if (!layout) return {};

      if (variant === "pulse") {
        return { opacity: pulseAnim };
      }

      switch (direction) {
        case "leftToRight":
          return {
            transform: [
              {
                translateX: shimmerAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-waveWidth, layout.width + waveWidth],
                }),
              },
            ],
          };
        case "rightToLeft":
          return {
            transform: [
              {
                translateX: shimmerAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [layout.width + waveWidth, -waveWidth],
                }),
              },
            ],
          };
        case "topToBottom":
          return {
            transform: [
              {
                translateY: shimmerAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-waveWidth, layout.height + waveWidth],
                }),
              },
            ],
          };
        case "bottomToTop":
          return {
            transform: [
              {
                translateY: shimmerAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [layout.height + waveWidth, -waveWidth],
                }),
              },
            ],
          };
        default:
          return {};
      }
    };

    return (
      <View
        onLayout={onLayout}
        className={className}
        style={[
          style,
          {
            overflow: "hidden",
            backgroundColor: isLoading
              ? backgroundColor || style?.backgroundColor
              : style?.backgroundColor || "transparent",
            opacity,
          },
        ]}
      >
        {!isLoading && (
          <Animated.View
            style={{
              opacity: fadeAnim,
            }}
          >
            {children}
          </Animated.View>
        )}
        {isLoading && layout && (
          <View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              overflow: "hidden",
            }}
            pointerEvents="none"
          >
            <Animated.View
              style={[
                {
                  width:
                    variant === "shimmer" &&
                    (direction === "leftToRight" || direction === "rightToLeft")
                      ? waveWidth
                      : layout.width,
                  height:
                    variant === "shimmer" &&
                    (direction === "topToBottom" || direction === "bottomToTop")
                      ? waveWidth
                      : layout.height,
                },
                getTransform(),
              ]}
            >
              {variant === "shimmer" ? (
                <LinearGradient
                  colors={themeColors}
                  start={
                    direction === "leftToRight" || direction === "rightToLeft"
                      ? { x: 0, y: 0.5 }
                      : { x: 0.5, y: 0 }
                  }
                  end={
                    direction === "leftToRight" || direction === "rightToLeft"
                      ? { x: 1, y: 0.5 }
                      : { x: 0.5, y: 1 }
                  }
                  style={{ flex: 1 }}
                />
              ) : (
                <View
                  style={{
                    flex: 1,
                    backgroundColor: themeColors[1],
                  }}
                />
              )}
            </Animated.View>
          </View>
        )}
      </View>
    );
  },
);

export const ShimmerGroup = memo(
  ({
    isLoading = true,
    children,
    preset = "dark",
    shimmerColors,
    duration = 1500,
    direction = "leftToRight",
    variant = "shimmer",
    opacity = 1,
  }) => {
    const propagateProps = (children) => {
      return React.Children.map(children, (child) => {
        if (!React.isValidElement(child)) {
          return child;
        }

        if (child.type === Shimmer || child.type === ShimmerEffect) {
          return React.cloneElement(child, {
            isLoading,
            preset: child.props.preset || preset,
            shimmerColors: child.props.shimmerColors || shimmerColors,
            duration: child.props.duration || duration,
            direction: child.props.direction || direction,
            variant: child.props.variant || variant,
            opacity: child.props.opacity ?? opacity,
          });
        }

        if (child.props && child.props.children) {
          return React.cloneElement(child, {
            children: propagateProps(child.props.children),
          });
        }

        return child;
      });
    };

    return <>{propagateProps(children)}</>;
  },
);
export const Shimmer = memo((props) => {
  return <ShimmerEffect {...props} />;
});
