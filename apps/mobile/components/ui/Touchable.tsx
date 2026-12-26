import { useEffect } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface TouchableProps extends Omit<PressableProps, 'style' | 'children'> {
  /** Corner radius at rest and while pressed. The shape change is the press feedback. */
  corner: number;
  pressedCorner: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export function Touchable({ corner, pressedCorner, style, children, disabled, onPressIn, onPressOut, ...rest }: TouchableProps) {
  const reduceMotion = useReducedMotion();
  const shape = useSharedValue(corner);
  const dim = useSharedValue(1);
  useEffect(() => {
    shape.set(reduceMotion ? corner : withSpring(corner, { duration: 300 }));
  }, [corner, reduceMotion, shape]);

  const animated = useAnimatedStyle(() => ({ borderRadius: shape.value, opacity: dim.value }));
  return (
    <AnimatedPressable
      role="button"
      {...rest}
      disabled={disabled}
      aria-disabled={disabled ?? undefined}
      onPressIn={(event) => {
        dim.set(withTiming(0.86, { duration: 80 }));
        if (!reduceMotion) shape.set(withSpring(pressedCorner, { duration: 250 }));
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        dim.set(withTiming(1, { duration: 160 }));
        if (!reduceMotion) shape.set(withSpring(corner, { duration: 350 }));
        onPressOut?.(event);
      }}
      style={[style, animated]}
    >
      {children}
    </AnimatedPressable>
  );
}
