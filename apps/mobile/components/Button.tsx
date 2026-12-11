import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

import { fontSize, fontWeight, radius, space, useColors } from "../theme";

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary";
  disabled?: boolean;
  // Affiché à la place de `label` pendant l'action en cours.
  pendingLabel?: string;
  isPending?: boolean;
};

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  pendingLabel,
  isPending = false,
}: ButtonProps) {
  const colors = useColors();
  const isPrimary = variant === "primary";
  const textColor = isPrimary ? colors.onAccent : colors.text;
  const isDisabled = disabled || isPending;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: isPending }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        isPrimary
          ? { backgroundColor: colors.accent, borderColor: colors.accent }
          : { backgroundColor: colors.surface, borderColor: colors.border },
        isDisabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
      ]}
    >
      {isPending ? <ActivityIndicator color={textColor} size="small" /> : null}
      <Text style={[styles.label, { color: textColor }]}>
        {isPending && pendingLabel ? pendingLabel : label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    minHeight: 48,
    paddingVertical: space[3],
    paddingHorizontal: space[5],
    borderWidth: 1,
    borderRadius: radius.full,
  },
  label: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  disabled: {
    opacity: 0.6,
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
});
