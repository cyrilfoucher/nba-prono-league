import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import type { ColorValue } from "react-native";

type IconName = ComponentProps<typeof Ionicons>["name"];

type TabBarIconProps = {
  name: IconName;
  outlineName: IconName;
  focused: boolean;
  color: ColorValue;
  size: number;
};

// Icône pleine pour l'onglet actif, en contour pour les autres.
export function TabBarIcon({ name, outlineName, focused, color, size }: TabBarIconProps) {
  // Ionicons n'accepte qu'un texte : c'est le cas des couleurs hexadécimales du thème.
  const iconColor = typeof color === "string" ? color : undefined;
  return <Ionicons name={focused ? name : outlineName} color={iconColor} size={size} />;
}
