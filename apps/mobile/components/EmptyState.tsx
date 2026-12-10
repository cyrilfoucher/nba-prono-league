import { StyleSheet, Text, View } from "react-native";

import { fontSize, fontWeight, radius, space, useColors } from "../theme";

type EmptyStateProps = {
  title: string;
  description: string;
};

export function EmptyState({ title, description }: EmptyStateProps) {
  const colors = useColors();

  return (
    <View style={[styles.container, { borderColor: colors.border }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {title}
      </Text>
      <Text style={[styles.description, { color: colors.textMuted }]}>{description}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    gap: space[2],
    paddingVertical: space[10],
    paddingHorizontal: space[4],
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: radius.md,
  },
  title: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
    textAlign: "center",
  },
  description: {
    maxWidth: 512,
    fontSize: fontSize.sm,
    textAlign: "center",
  },
});
