import React, { useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import { Trash2 } from 'lucide-react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { AppText } from './AppText';

const ACTION_WIDTH = 84;
const OPEN_THRESHOLD = 42;
const FULL_SWIPE_THRESHOLD = 148;

interface SwipeToDeleteRowProps {
  children: React.ReactNode;
  onDelete: () => void;
  deleteLabel?: string;
}

export function SwipeToDeleteRow({
  children,
  onDelete,
  deleteLabel = 'Delete',
}: SwipeToDeleteRowProps) {
  const { colors } = useTheme();
  const [translateX] = useState(() => new Animated.Value(0));
  const openOffsetRef = useRef(0);

  const snapTo = (toValue: number) => {
    openOffsetRef.current = toValue;
    Animated.spring(translateX, {
      toValue,
      useNativeDriver: true,
      bounciness: 0,
      speed: 22,
    }).start();
  };

  const triggerDelete = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    openOffsetRef.current = 0;
    Animated.timing(translateX, {
      toValue: -420,
      duration: 150,
      useNativeDriver: true,
    }).start(() => {
      onDelete();
    });
  };

  const pan = usePanGesture({
    disableReanimated: true,
    activeOffsetX: [-12, 999],
    failOffsetY: [-10, 10],
    onUpdate: (e) => {
      const next = Math.min(0, Math.max(-FULL_SWIPE_THRESHOLD - 32, openOffsetRef.current + e.translationX));
      translateX.setValue(next);
    },
    onDeactivate: (e) => {
      const finalX = openOffsetRef.current + e.translationX;
      if (finalX <= -FULL_SWIPE_THRESHOLD || (e.velocityX < -900 && finalX < -ACTION_WIDTH)) {
        triggerDelete();
      } else if (finalX <= -OPEN_THRESHOLD) {
        snapTo(-ACTION_WIDTH);
      } else {
        snapTo(0);
      }
    },
  });

  return (
    <View style={styles.container}>
      <View style={[styles.actionBackdrop, { backgroundColor: colors.danger }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={deleteLabel}
          onPress={triggerDelete}
          style={styles.deleteBtn}
        >
          <Trash2 size={18} color="#FFFFFF" strokeWidth={1.9} />
          <AppText variant="caption" style={styles.deleteText}>
            {deleteLabel}
          </AppText>
        </Pressable>
      </View>

      <GestureDetector gesture={pan}>
        <Animated.View
          style={[
            styles.foreground,
            { backgroundColor: colors.background, transform: [{ translateX }] },
          ]}
        >
          {children}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
  },
  actionBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'stretch',
  },
  deleteBtn: {
    width: ACTION_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  deleteText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  foreground: {
    width: '100%',
  },
});
