import type { Ref } from "react";
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from "react-native";

import { fontSize, fontWeight, radius, space, useColors } from "../theme";

type TextFieldProps = Omit<TextInputProps, "style"> & {
  label: string;
  ref?: Ref<TextInputInstance>;
};

export function TextField({ label, ref, editable = true, ...inputProps }: TextFieldProps) {
  const colors = useColors();

  return (
    <View style={styles.field}>
      {/* Le libellé visible est déjà lu avec le champ : inutile de le lire deux fois. */}
      <Text
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={[styles.label, { color: colors.text }]}
      >
        {label}
      </Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        accessibilityState={{ disabled: !editable }}
        editable={editable}
        placeholderTextColor={colors.textMuted}
        style={[
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.background,
            borderColor: colors.border,
          },
        ]}
        {...inputProps}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: space[2],
  },
  label: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.bold,
  },
  input: {
    minHeight: 48,
    paddingVertical: space[3],
    paddingHorizontal: space[4],
    borderWidth: 1,
    borderRadius: radius.md,
    fontSize: fontSize.md,
  },
});
