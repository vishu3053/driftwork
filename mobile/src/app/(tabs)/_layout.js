import { Tabs } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '../../theme';
import { useApp } from '../../context/AppContext';

export default function TabLayout() {
  const t = useTheme();
  const { tracker } = useApp();
  const savedCount = Object.keys(tracker).length;

  const icon = (name) => ({ color, focused }) => (
    <Ionicons name={focused ? name : `${name}-outline`} size={24} color={color} />
  );

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: t.primary,
        tabBarInactiveTintColor: t.textMuted,
        tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.border },
        headerStyle: { backgroundColor: t.surface },
        headerTintColor: t.text,
        headerTitleStyle: { fontWeight: '800' },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: t.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Discover', headerShown: false, tabBarIcon: icon('compass') }} />
      <Tabs.Screen name="copilot" options={{ title: 'Copilot', tabBarIcon: icon('sparkles') }} />
      <Tabs.Screen
        name="tracker"
        options={{
          title: 'Tracker',
          tabBarIcon: icon('albums'),
          tabBarBadge: savedCount || undefined,
          tabBarBadgeStyle: { backgroundColor: t.accent, color: '#fff', fontSize: 11 },
        }}
      />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('person-circle') }} />
    </Tabs>
  );
}
