import React, { useEffect, useState, useCallback, useMemo, memo } from "react";
import { View, StyleSheet } from "react-native";
import Animated, {
  withTiming,
  Easing,
  withRepeat,
  useSharedValue,
  useAnimatedStyle,
  interpolate,
  useDerivedValue,
} from "react-native-reanimated";
import MaskedView from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";

import {
  DEFAULT_FLOAT_CONFIG,
  DEFAULT_ROUND_CONFIG,
  DEFAULT_SHIMMER_CONFIG,
  DEFAULT_TEXT,
  DEFAULT_TEXT_COLOR,
  MASK_COLOR,
  PADDING,
} from "./conf";
import { scheduleOnRN } from "react-native-worklets";

const AnimatedCharacter = memo(
  ({
    char,
    charIndex,
    style,
    textColor,
    floatConfig,
    shimmerProgress,
    totalChars,
    shimmerWidth,
  }) => {
    const charPosition = totalChars > 1 ? charIndex / (totalChars - 1) : 0;

    const shimmerRange = 1 + shimmerWidth * 2;

    const shimmerCenterAtChar = (charPosition + shimmerWidth) / shimmerRange;

    const windowSize = shimmerWidth / shimmerRange;

    const floatProgress = useDerivedValue(() => {
      const shimmerPos = shimmerProgress.value;
      const distance = Math.abs(shimmerPos - shimmerCenterAtChar);
      if (distance < windowSize) {
        const normalizedDistance = distance / windowSize;
        return Math.cos(normalizedDistance * Math.PI) * 0.5 + 0.5;
      }

      return 0;
    }, [shimmerCenterAtChar, windowSize]);

    const animatedStyle = useAnimatedStyle(() => {
      const translateY = floatProgress.value * -floatConfig.distance;
      const scale = 1 + floatProgress.value * floatConfig.scaleAmount;

      return {
        transform: [{ translateY }, { scale }],
      };
    }, [floatConfig.distance, floatConfig.scaleAmount]);

    return (
      <Animated.Text style={[style, { color: textColor }, animatedStyle]}>
        {char}
      </Animated.Text>
    );
  },
);

const TextRenderer = memo(
  ({
    words,
    textStyle,
    textColor,
    floatConfig,
    shimmerProgress,
    totalChars,
    shimmerWidth,
    isMask = false,
  }) => {
    const renderContent = useMemo(() => {
      let charIndex = 0;
      const keyPrefix = isMask ? "mask" : "char";
      const color = isMask ? MASK_COLOR : textColor;

      return words.flatMap((word, wordIndex) => {
        const chars = Array.from(word);
        const wordChars = chars.map((char) => {
          const currentCharIndex = charIndex;
          charIndex++;
          return (
            <AnimatedCharacter
              key={`${keyPrefix}-${currentCharIndex}`}
              char={char}
              charIndex={currentCharIndex}
              style={textStyle}
              textColor={color}
              floatConfig={floatConfig}
              shimmerProgress={shimmerProgress}
              totalChars={totalChars}
              shimmerWidth={shimmerWidth}
            />
          );
        });

        if (wordIndex < words.length - 1) {
          const spaceIndex = charIndex;
          charIndex++;
          wordChars.push(
            <AnimatedCharacter
              key={`${keyPrefix}-space-${wordIndex}`}
              char=" "
              charIndex={spaceIndex}
              style={textStyle}
              textColor={color}
              floatConfig={floatConfig}
              shimmerProgress={shimmerProgress}
              totalChars={totalChars}
              shimmerWidth={shimmerWidth}
            />,
          );
        }

        return wordChars;
      });
    }, [
      words,
      textStyle,
      textColor,
      floatConfig,
      shimmerProgress,
      totalChars,
      shimmerWidth,
      isMask,
    ]);

    return <>{renderContent}</>;
  },
);

export const ShimmerWaveText = memo(
  ({
    text = DEFAULT_TEXT,
    containerStyle,
    textStyle,
    textColor = DEFAULT_TEXT_COLOR,
    shimmerConfig = {},
    floatConfig = {},
    roundConfig = {},
  }) => {
    const mergedShimmerConfig = useMemo(
      () => ({
        ...DEFAULT_SHIMMER_CONFIG,
        ...shimmerConfig,
      }),
      [shimmerConfig],
    );

    const mergedFloatConfig = useMemo(
      () => ({
        ...DEFAULT_FLOAT_CONFIG,
        ...floatConfig,
      }),
      [floatConfig],
    );

    const mergedRoundConfig = useMemo(
      () => ({
        ...DEFAULT_ROUND_CONFIG,
        ...roundConfig,
      }),
      [roundConfig],
    );

    const shimmerProgress = useSharedValue(0);
    const [dimensions, setDimensions] = useState({
      width: 0,
      height: 0,
    });
    const [roundTrigger, setRoundTrigger] = useState(0);
    const animationStateRef = React.useRef({
      currentRound: 0,
    });

    const words = useMemo(() => text.split(" "), [text]);

    const totalChars = useMemo(() => {
      return text.length;
    }, [text]);

    const flattenedTextStyle = useMemo(
      () => StyleSheet.flatten([styles.text, textStyle]),
      [textStyle],
    );

    const startNextRound = useCallback(() => {
      animationStateRef.current.currentRound += 1;
      setRoundTrigger((prev) => prev + 1);
    }, []);

    useEffect(() => {
      if (dimensions.width > 0) {
        const isInfinite = mergedRoundConfig.total === -1;

        if (isInfinite) {
          shimmerProgress.value = withRepeat(
            withTiming(1, {
              duration: mergedShimmerConfig.duration,
              easing: Easing.linear,
            }),
            -1,
            false,
          );
        } else {
          const animateRound = () => {
            shimmerProgress.value = 0;
            shimmerProgress.value = withTiming(
              1,
              {
                duration: mergedShimmerConfig.duration,
                easing: Easing.linear,
              },
              (finished) => {
                if (finished) {
                  ("worklet");
                  if (
                    animationStateRef.current.currentRound <
                    mergedRoundConfig.total - 1
                  ) {
                    setTimeout(() => {
                      scheduleOnRN(startNextRound);
                    }, mergedRoundConfig.delayBetween);
                  }
                }
              },
            );
          };
          animateRound();
        }
      }
    }, [
      dimensions.width,
      mergedShimmerConfig.duration,
      mergedRoundConfig.total,
      mergedRoundConfig.delayBetween,
      roundTrigger,
      shimmerProgress,
      startNextRound,
    ]);

    const animatedShimmerStyle = useAnimatedStyle(() => {
      const shimmerWidthValue = dimensions.width * mergedShimmerConfig.width;
      const translateX = interpolate(
        shimmerProgress.value,
        [0, 1],
        [-shimmerWidthValue, dimensions.width + shimmerWidthValue],
      );

      return {
        transform: [{ translateX }],
      };
    }, [dimensions.width, mergedShimmerConfig.width]);

    const handleLayout = useCallback((event) => {
      const { width, height } = event.nativeEvent.layout;
      setDimensions({ width, height });
    }, []);

    const shimmerWidthValue = useMemo(
      () => dimensions.width * mergedShimmerConfig.width,
      [dimensions.width, mergedShimmerConfig.width],
    );

    const extraSpace =
      mergedFloatConfig.distance + mergedFloatConfig.scaleAmount * 10;

    return (
      <View style={[styles.container, containerStyle]}>
        <View
          style={[
            styles.contentWrapper,
            {
              paddingTop: PADDING + extraSpace,
              paddingBottom: PADDING,
              paddingHorizontal: PADDING,
            },
          ]}
          onLayout={handleLayout}
        >
          <View style={[styles.textWrapper, styles.hiddenLayer]}>
            <TextRenderer
              words={words}
              textStyle={flattenedTextStyle}
              textColor={textColor}
              floatConfig={mergedFloatConfig}
              shimmerProgress={shimmerProgress}
              totalChars={totalChars}
              shimmerWidth={mergedShimmerConfig.width}
            />
          </View>

          {dimensions.width > 0 && (
            <MaskedView
              style={[
                StyleSheet.absoluteFill,
                {
                  width: dimensions.width,
                  height: dimensions.height + extraSpace * 2,
                  left: PADDING,
                  top: PADDING,
                },
              ]}
              maskElement={
                <View style={[styles.textWrapper, { paddingTop: extraSpace }]}>
                  <TextRenderer
                    words={words}
                    textStyle={flattenedTextStyle}
                    textColor={MASK_COLOR}
                    floatConfig={mergedFloatConfig}
                    shimmerProgress={shimmerProgress}
                    totalChars={totalChars}
                    shimmerWidth={mergedShimmerConfig.width}
                    isMask
                  />
                </View>
              }
            >
              <View
                style={[
                  styles.shimmerContainer,
                  {
                    width: dimensions.width,
                    height: dimensions.height + extraSpace * 2,
                    backgroundColor: textColor,
                  },
                ]}
              >
                <Animated.View
                  style={[
                    {
                      width: shimmerWidthValue,
                      height: "100%",
                    },
                    animatedShimmerStyle,
                  ]}
                >
                  <LinearGradient
                    colors={mergedShimmerConfig.colors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={{
                      width: shimmerWidthValue,
                      height: "100%",
                    }}
                  />
                </Animated.View>
              </View>
            </MaskedView>
          )}
        </View>
      </View>
    );
  },
);

ShimmerWaveText.displayName = "ShimmerWaveText";

const styles = StyleSheet.create({
  container: {
    alignItems: "flex-start",
    justifyContent: "center",
  },
  contentWrapper: {
    position: "relative",
    overflow: "visible",
  },
  textWrapper: {
    flexDirection: "row",
    flexWrap: "wrap",
    overflow: "visible",
  },
  text: {
    fontSize: 18,
  },
  hiddenLayer: {
    opacity: 0,
  },
  shimmerContainer: {
    overflow: "visible",
  },
});
