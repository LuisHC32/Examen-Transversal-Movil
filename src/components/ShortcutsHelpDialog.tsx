import React, { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Dialog, Portal, useTheme } from 'react-native-paper';
import { A11Y_LABELS } from '../constants/messages';
import type { AppTheme } from '../theme/theme';
import { AppButton } from './AppButton';
import { AppText } from './AppText';

export interface ShortcutsHelpDialogProps {
  visible: boolean;
  onDismiss: () => void;
  onRestoreFocus?: () => void;
}

const SHORTCUTS_LIST: Array<{ keys: string; description: string }> = [
  { keys: 'N', description: 'Crear un nuevo evento' },
  { keys: '/', description: 'Enfocar la búsqueda de eventos' },
  { keys: 'G luego M', description: 'Ir a Mis eventos' },
  { keys: 'G luego E', description: 'Ir a Explorar' },
  { keys: 'G luego N', description: 'Ir a Notificaciones' },
  { keys: 'G luego C', description: 'Ir a Calendarios' },
  { keys: 'G luego P', description: 'Ir a Perfil' },
  { keys: '?', description: 'Abrir esta ayuda de atajos' },
  { keys: 'Esc', description: 'Cerrar el diálogo abierto' },
];

export const ShortcutsHelpDialog: React.FC<ShortcutsHelpDialogProps> = ({
  visible,
  onDismiss,
  onRestoreFocus,
}) => {
  const theme = useTheme<AppTheme>();

  const handleClose = () => {
    onDismiss();
    onRestoreFocus?.();
  };

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible]);

  return (
    <Portal>
      <Dialog visible={visible} onDismiss={handleClose}>
        <View accessibilityViewIsModal testID="shortcuts-help-dialog">
          <Dialog.Title>{A11Y_LABELS.shortcutsHelp}</Dialog.Title>
          <Dialog.Content>
            <AppText
              variant="bodySmall"
              style={[styles.intro, { color: theme.colors.onSurfaceVariant }]}
            >
              Puedes desactivar estos atajos en Perfil → Accesibilidad. No se activan mientras
              escribes en un campo de texto.
            </AppText>
            {SHORTCUTS_LIST.map((item) => (
              <View key={item.keys} style={styles.row}>
                <AppText
                  variant="labelLarge"
                  style={[styles.keyBadge, { color: theme.colors.primary }]}
                >
                  {item.keys}
                </AppText>
                <AppText variant="bodyMedium" style={styles.desc}>
                  {item.description}
                </AppText>
              </View>
            ))}
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton
              label="Cerrar"
              accessibilityLabel={A11Y_LABELS.closeDialog}
              onPress={handleClose}
              testID="shortcuts-help-close"
            />
          </Dialog.Actions>
        </View>
      </Dialog>
    </Portal>
  );
};

const styles = StyleSheet.create({
  intro: { marginBottom: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    gap: 12,
  },
  keyBadge: { minWidth: 88 },
  desc: { flex: 1 },
});
