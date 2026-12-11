import { useEffect } from "react";
import { AccessibilityInfo, Platform, StyleSheet, Text } from "react-native";

import { fontSize, radius, space, useColors } from "../theme";

type FormErrorProps = {
  message: string | null;
};

export function FormError({ message }: FormErrorProps) {
  const colors = useColors();

  // Sur iOS, le rôle « alert » ne suffit pas à faire lire le message par VoiceOver.
  useEffect(() => {
    if (message && Platform.OS === "ios") {
      AccessibilityInfo.announceForAccessibility(message);
    }
  }, [message]);

  if (!message) {
    return null;
  }
  return (
    <Text
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      style={[styles.error, { color: colors.error, borderColor: colors.error }]}
    >
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  error: {
    paddingVertical: space[3],
    paddingHorizontal: space[4],
    borderWidth: 1,
    borderRadius: radius.md,
    fontSize: fontSize.sm,
  },
});
