import { Tabs } from "expo-router/js-tabs";

import { TabBarIcon } from "../../components/TabBarIcon";
import { fontSize, fontWeight, headerColors, useColors } from "../../theme";

export default function TabsLayout() {
  const colors = useColors();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: headerColors.background },
        headerTintColor: headerColors.text,
        headerTitleStyle: { fontSize: fontSize.lg, fontWeight: fontWeight.bold },
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accentText,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: fontSize.xs, fontWeight: fontWeight.bold },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Matchs",
          tabBarIcon: (props) => (
            <TabBarIcon name="basketball" outlineName="basketball-outline" {...props} />
          ),
        }}
      />
      <Tabs.Screen
        name="ligues"
        options={{
          title: "Ligues",
          tabBarIcon: (props) => (
            <TabBarIcon name="trophy" outlineName="trophy-outline" {...props} />
          ),
        }}
      />
      <Tabs.Screen
        name="assistant"
        options={{
          title: "Assistant",
          tabBarIcon: (props) => (
            <TabBarIcon name="chatbubbles" outlineName="chatbubbles-outline" {...props} />
          ),
        }}
      />
      <Tabs.Screen
        name="profil"
        options={{
          title: "Profil",
          tabBarIcon: (props) => (
            <TabBarIcon name="person" outlineName="person-outline" {...props} />
          ),
        }}
      />
    </Tabs>
  );
}
