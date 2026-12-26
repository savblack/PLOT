import { Tabs } from 'expo-router';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { useTheme } from '../../contexts/ThemeContext';
import { palettes, stageBGlass } from '../../lib/tokens';
import { STAGE_B_NAV_ITEMS } from '@plot/core/navigation.js';
import Icon from '../../components/Icon';
import { TAB_BAR_HEIGHT, TAB_BAR_INSET, tabBarBottom } from '../../lib/tabBar';
import AppIconEntitlement from '../../components/AppIconEntitlement';

// The tab bar's glass. The ultra-thin material
// lets the page show through, a faint tint keeps the icons readable on busy
// posters, and a bright top edge reads as light catching glass.
function StageBTabBarBackground() {
  const { colors, resolved } = useTheme();
  const dark = resolved === 'dark';
  return (
    <BlurView
      intensity={55}
      tint={dark ? 'systemUltraThinMaterialDark' : 'systemUltraThinMaterialLight'}
      style={[StyleSheet.absoluteFill, {
        borderRadius: TAB_BAR_HEIGHT / 2,
        overflow: 'hidden',
        // Enough body that the grey icons still read over dark artwork (the feeds run
        // full screen under the bar).
        backgroundColor: stageBGlass(colors, dark),
        borderWidth: 1,
        borderColor: dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.75)',
      }]}
    />
  );
}

// Stage B (issue #1874): the five destinations of web's StageBNav.jsx, from
// the same STAGE_B_NAV_ITEMS, each on the route this app already has for it.
const STAGE_B_ROUTES: Record<string, string> = {
  home: 'index',
  search: 'search',
  'my-lists': 'my-lists',
  calendar: 'calendar',
  'for-you': 'for-you',
};
// Every other screen in this group stays reachable and off the bar. More is
// gone: what its drawer held is behind the avatar in the header.
const STAGE_B_HIDDEN = [
  'history', 'search', 'profile', 'new-releases', 'u/[username]', 'insights', 'settings',
  'requests', 'notifications', 'tonight', 'watchlist-visibility', 'themes', 'home-layout',
  'app-icon', 'smart-list/[id]', 'smart-lists', 'media/[id]', 'profile-section',
  'person/[personId]', 'browse', 'your-people', 'people-you-follow',
];

// Four tabs on the phone (Savannah, 18 Dec 2026). Search is at the top of every
// screen, and your profile opens from your picture on the Library page
// (Figma "Proposal / Library + Profile · Option 1"), so neither has a tab.
const STAGE_B_PHONE_ITEMS = STAGE_B_NAV_ITEMS.filter(item => item.id !== 'search');

function StageBTabsLayout() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  return (
    <>
      <AppIconEntitlement />
      <Tabs
        // Back returns to the screen you came from. The default ("firstRoute")
        // sent every Back in this group to Home: Insights opened from your
        // profile, and App icon opened from Settings, both landed on Home
        // (seen on an iPhone, 22 Dec 2026).
        backBehavior="history"
        screenOptions={{
          headerShown: false,
          // Icons only (Savannah, 16 Dec 2026). Each tab keeps its name for
          // VoiceOver through tabBarAccessibilityLabel below.
          tabBarShowLabel: false,
          // A floating glass pill, narrower now that there are no words.
          tabBarStyle: {
            position: 'absolute',
            marginHorizontal: TAB_BAR_INSET,
            bottom: tabBarBottom(insets.bottom),
            height: TAB_BAR_HEIGHT,
            // The navigator adds the home-indicator inset as padding inside the bar;
            // the bar already floats clear of it, so that pushed icons up.
            paddingTop: 0,
            paddingBottom: 0,
            borderRadius: TAB_BAR_HEIGHT / 2,
            backgroundColor: 'transparent',
            borderTopWidth: 0,
            elevation: 0,
            // Soft charcoal, the ink colour, in both themes.
            shadowColor: palettes.light.textPrimary,
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.12,
            shadowRadius: 16,
          },
          // The navigator keeps room for a label even when none is shown, which left
          // the icon about 6pt above the pill's middle; the top padding gives it back.
          tabBarItemStyle: { height: TAB_BAR_HEIGHT, paddingTop: 12, paddingBottom: 0, justifyContent: 'center', alignItems: 'center' },
          tabBarBackground: () => <StageBTabBarBackground />,
          tabBarActiveTintColor: colors.accentText,
          tabBarInactiveTintColor: colors.textMuted,
        }}
      >
        {STAGE_B_PHONE_ITEMS.map(item => (
          <Tabs.Screen
            key={item.id}
            name={STAGE_B_ROUTES[item.id]}
            options={{
              title: item.label,
              tabBarAccessibilityLabel: item.label,
              tabBarIcon: ({ color }) => <Icon name={item.icon} size={26} color={String(color)} />,
            }}
          />
        ))}
        {STAGE_B_HIDDEN.map(name => <Tabs.Screen key={name} name={name} options={{ href: null }} />)}
      </Tabs>
    </>
  );
}

export default function AppLayout() {
  return <StageBTabsLayout />;
}
