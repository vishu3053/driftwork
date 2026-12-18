import { Tabs } from 'expo-router';
import { useTheme, F } from '../../theme';
import { useApp } from '../../context/AppContext';
import TabBar, { SettingsButton } from '../../components/TabBar';

export default function TabLayout() {
  const t = useTheme();
  const { tracker } = useApp();
  const savedCount = Object.keys(tracker).length;

  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: t.background },
        headerTintColor: t.text,
        headerTitleStyle: { fontFamily: F[800], fontSize: 22 },
        headerTitleAlign: 'left',
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: t.background },
        headerRight: () => <SettingsButton />,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Discover', headerShown: false }} />
      <Tabs.Screen name="copilot" options={{ title: 'Copilot' }} />
      <Tabs.Screen name="tracker" options={{ title: 'Tracker', tabBarBadge: savedCount || undefined }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}

