import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Dialog, Portal, useTheme } from 'react-native-paper';
import { AUTH_MESSAGES, SHARE_MESSAGES } from '../constants/messages';
import {
  buildSocialShareUrls,
  canSharePublicLink,
  copyEventSummary,
  openSocialShareUrl,
  shareEventNative,
} from '../services/share';
import type { AppTheme } from '../theme/theme';
import type { LocalEvent } from '../types/Event';
import { AppButton } from './AppButton';
import { AppText } from './AppText';
import { LiveRegion } from './LiveRegion';

export interface ShareSheetProps {
  visible: boolean;
  event: LocalEvent;
  onDismiss: () => void;
}

export const ShareSheet: React.FC<ShareSheetProps> = ({ visible, event, onDismiss }) => {
  const theme = useTheme<AppTheme>();
  const [feedback, setFeedback] = useState<string | null>(null);

  const publicAllowed = canSharePublicLink(event);
  const socialUrls = buildSocialShareUrls(event);

  const handleCopy = async () => {
    await copyEventSummary(event);
    setFeedback(SHARE_MESSAGES.copied);
  };

  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onDismiss}>
        <View accessibilityViewIsModal>
          <Dialog.Title>{SHARE_MESSAGES.title}</Dialog.Title>
          <Dialog.Content>
            {feedback ? <LiveRegion message={feedback} visible politeness="polite" /> : null}

            {!publicAllowed ? (
              <AppText
                variant="bodyMedium"
                style={[styles.notice, { color: theme.colors.onSurfaceVariant }]}
              >
                {SHARE_MESSAGES.privateNotice}
              </AppText>
            ) : null}

            <View style={styles.actions}>
              {publicAllowed ? (
                <>
                  <AppButton
                    label={SHARE_MESSAGES.nativeShare}
                    icon="share-variant"
                    onPress={() => {
                      void shareEventNative(event);
                    }}
                    testID="share-native-btn"
                  />
                  {socialUrls ? (
                    <>
                      <AppButton
                        label={SHARE_MESSAGES.shareX}
                        icon="twitter"
                        mode="outlined"
                        onPress={() => {
                          void openSocialShareUrl(socialUrls.x);
                        }}
                        testID="share-x-btn"
                      />
                      <AppButton
                        label={SHARE_MESSAGES.shareWhatsApp}
                        icon="whatsapp"
                        mode="outlined"
                        onPress={() => {
                          void openSocialShareUrl(socialUrls.whatsapp);
                        }}
                        testID="share-wa-btn"
                      />
                      <AppButton
                        label={SHARE_MESSAGES.shareLinkedIn}
                        icon="linkedin"
                        mode="outlined"
                        onPress={() => {
                          void openSocialShareUrl(socialUrls.linkedin);
                        }}
                        testID="share-li-btn"
                      />
                    </>
                  ) : null}
                </>
              ) : null}

              <AppButton
                label={SHARE_MESSAGES.copySummary}
                icon="content-copy"
                mode="outlined"
                onPress={() => {
                  void handleCopy();
                }}
                testID="share-copy-btn"
              />
            </View>
          </Dialog.Content>
          <Dialog.Actions>
            <AppButton
              label={AUTH_MESSAGES.cancel}
              mode="text"
              onPress={onDismiss}
              testID="share-close-btn"
            />
          </Dialog.Actions>
        </View>
      </Dialog>
    </Portal>
  );
};

const styles = StyleSheet.create({
  notice: { marginBottom: 12 },
  actions: { gap: 10 },
});
