import { formatLongDay, getCurrentParisDay } from "@repo/core";
import { StyleSheet, Text } from "react-native";

import { fontSize, fontWeight, useColors } from "../theme";

export function TodayLabel() {
  const colors = useColors();

  return (
    <Text style={[styles.label, { color: colors.accentText }]}>
      {formatLongDay(getCurrentParisDay())}
    </Text>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
    textTransform: "capitalize",
  },
});
