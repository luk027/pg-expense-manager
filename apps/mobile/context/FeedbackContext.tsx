import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components/ui/Button';
import { Text } from '../components/ui/Text';
import { TextField } from '../components/ui/TextField';
import { useTheme } from '../lib/theme';
import { MAX_CONTENT_WIDTH, MIN_TOUCH, radius, space } from '../lib/tokens';

interface SnackbarOptions {
  action?: { label: string; onPress: () => void };
}

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel: string;
  destructive?: boolean;
  /** Adds a required text box. Its text is what confirm() returns. */
  input?: { label: string; minLength: number };
}

interface FeedbackValue {
  showSnackbar: (message: string, options?: SnackbarOptions) => void;
  /** Resolves to null when cancelled, otherwise to the typed text (or an empty string). */
  confirm: (options: ConfirmOptions) => Promise<string | null>;
}

const FeedbackContext = createContext<FeedbackValue | null>(null);

type OpenDialog = ConfirmOptions & { resolve: (value: string | null) => void };

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [snackbar, setSnackbar] = useState<{ id: number; message: string; action?: SnackbarOptions['action'] } | null>(null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const nextId = useRef(0);

  const showSnackbar = useCallback((message: string, options: SnackbarOptions = {}) => {
    setSnackbar({ id: ++nextId.current, message, action: options.action });
  }, []);
  const confirm = useCallback(
    (options: ConfirmOptions) => new Promise<string | null>((resolve) => setDialog({ ...options, resolve })),
    []
  );

  useEffect(() => {
    if (!snackbar) return;
    const timer = setTimeout(() => setSnackbar(null), snackbar.action ? 6000 : 4000);
    return () => clearTimeout(timer);
  }, [snackbar]);

  const value = useMemo(() => ({ showSnackbar, confirm }), [showSnackbar, confirm]);
  const close = (result: string | null) => {
    dialog?.resolve(result);
    setDialog(null);
  };

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {snackbar && <SnackbarView key={snackbar.id} message={snackbar.message} action={snackbar.action} onClose={() => setSnackbar(null)} />}
      <Modal visible={dialog !== null} transparent animationType="fade" onRequestClose={() => close(null)} statusBarTranslucent navigationBarTranslucent>
        {dialog && <DialogView {...dialog} onClose={close} />}
      </Modal>
    </FeedbackContext.Provider>
  );
}

function SnackbarView({ message, action, onClose }: { message: string; action?: SnackbarOptions['action']; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Animated.View
      entering={FadeInDown.duration(200).reduceMotion(ReduceMotion.System)}
      exiting={FadeOutDown.duration(150).reduceMotion(ReduceMotion.System)}
      // Sits above the tab bar and page buttons.
      style={[styles.snackbarArea, { bottom: insets.bottom + 92 }]}
      pointerEvents="box-none"
    >
      <View style={[styles.snackbar, { backgroundColor: colors.snackbar }]} accessibilityLiveRegion="polite" role="status">
        <Text variant="small" style={[styles.snackbarText, { color: colors.onSnackbar }]}>
          {message}
        </Text>
        {action && (
          <Pressable
            role="button"
            onPress={() => {
              action.onPress();
              onClose();
            }}
            style={styles.snackbarAction}
          >
            <Text variant="label" style={{ color: colors.onSnackbar, textDecorationLine: 'underline' }}>
              {action.label}
            </Text>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

function DialogView({ title, message, confirmLabel, destructive, input, onClose }: ConfirmOptions & { onClose: (result: string | null) => void }) {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const isValid = !input || text.trim().length >= input.minLength;
  return (
    <View style={[styles.scrim, { backgroundColor: colors.scrim }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => onClose(null)} accessibilityLabel="Close" tabIndex={-1} />
      <View style={[styles.dialog, { backgroundColor: colors.card }]} role="dialog" aria-modal accessibilityViewIsModal>
        <Text variant="title" role="heading">
          {title}
        </Text>
        {message && (
          <Text variant="small" tone="muted">
            {message}
          </Text>
        )}
        {input && <TextField label={input.label} value={text} onChangeText={setText} autoFocus maxLength={300} />}
        <View style={styles.dialogButtons}>
          <Button title="Cancel" variant="text" onPress={() => onClose(null)} />
          <Button title={confirmLabel} variant={destructive ? 'danger' : 'filled'} disabled={!isValid} onPress={() => onClose(text.trim())} />
        </View>
      </View>
    </View>
  );
}

export function useFeedback(): FeedbackValue {
  const value = useContext(FeedbackContext);
  if (!value) throw new Error('useFeedback must be used inside FeedbackProvider');
  return value;
}

const styles = StyleSheet.create({
  snackbarArea: { position: Platform.OS === 'web' ? ('fixed' as 'absolute') : 'absolute', left: space.lg, right: space.lg, alignItems: 'center' },
  snackbar: { width: '100%', maxWidth: MAX_CONTENT_WIDTH - space.xxl, minHeight: MIN_TOUCH, borderRadius: radius.lg, flexDirection: 'row', alignItems: 'center', paddingLeft: space.lg },
  snackbarText: { flex: 1, paddingVertical: space.md, paddingRight: space.lg },
  snackbarAction: { minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.lg },
  scrim: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: space.xl },
  dialog: { width: '100%', maxWidth: 400, borderRadius: radius.hero, padding: space.xl, gap: space.lg },
  dialogButtons: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: space.sm },
});
