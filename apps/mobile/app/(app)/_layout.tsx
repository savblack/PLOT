import { Tabs } from 'expo-router';
import { Image, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../contexts/ThemeContext';
import { fontFamily, palettes } from '../../lib/tokens';
import { useAppData } from '../../contexts/AppDataContext';
import { LIBRARY_STAGE_B } from '@plot/core/copy/libraryStageB.js';
import GlassSurface from '../../components/GlassSurface';
import { TrailerHostProvider } from '../../components/stageB/TrailerHost';
import { DescribeButtonProvider } from '../../components/stageB/DescribeButton';
import { FOR_YOU_TRAILERS_ENABLED } from '../../lib/launchFeatures';
import { STAGE_B_NAV_ITEMS } from '@plot/core/navigation.js';
import Icon from '../../components/Icon';
import { TAB_BAR_HEIGHT, TAB_BAR_INSET, tabBarBottom } from '../../lib/tabBar';
import AppIconEntitlement from '../../components/AppIconEntitlement';

// The tab bar's glass: the app's one glass surface (components/GlassSurface.tsx),
// Apple's Liquid Glass on iOS 26 and the system blur before it.
function StageBTabBarBackground() {
  return <GlassSurface radius={TAB_BAR_HEIGHT / 2} style={StyleSheet.absoluteFill} interactive />;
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
  'person/[personId]', 'browse', 'your-people', 'people-you-follow', 'describe',
];

// Four tabs on the phone (Savannah, 18 Dec 2026). Search is at the top of every
// screen, and your profile opens from your picture on the Library page
// (Figma "Proposal / Library + Profile · Option 1"), so neither has a tab.
// The phone's own order (Savannah, 27 Dec 2026): Home, For You, Calendar, then
// you last (your picture; it opens the profile tab, which holds the Library).
// Web keeps the order in STAGE_B_NAV_ITEMS.
const STAGE_B_PHONE_ORDER = ['home', 'for-you', 'calendar', 'my-lists'];
const STAGE_B_PHONE_ITEMS = STAGE_B_PHONE_ORDER.flatMap(id => STAGE_B_NAV_ITEMS.filter(item => item.id === id));

// The last tab is you: your picture, or your initial on the brand fill, with
// a ring while you are on it (Savannah, 27 Dec 2026). It opens the profile
// tab, where the Library lives.
function TabAvatar({ focused }: { focused: boolean }) {
  const { colors } = useTheme();
  const { profile, user } = useAppData();
  const initial = (profile?.first_name || profile?.username || user?.email || '?').charAt(0).toUpperCase();
  return (
    <View style={[tabStyles.ring, { borderColor: focused ? colors.accentText : 'transparent' }]}>
      <View style={[tabStyles.avatar, { backgroundColor: colors.accentFill }]}>
        {profile?.avatar_url
          ? <Image source={{ uri: profile.avatar_url }} style={tabStyles.avatar} />
          : <Text style={[tabStyles.initial, { color: colors.onAccentFill }]} maxFontSizeMultiplier={1}>{initial}</Text>}
      </View>
    </View>
  );
}

const tabStyles = StyleSheet.create({
  ring: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 26, height: 26, borderRadius: 13, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fontFamily.sansBold, fontSize: 13, lineHeight: 16 },
});

function StageBTabsLayout() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  return (
    <>
      <AppIconEntitlement />
      <TrailerHostProvider enabled={FOR_YOU_TRAILERS_ENABLED}>
      <DescribeButtonProvider>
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
              // For You loads with the app, so tapping it never shows a loading page (Savannah, 27 Dec 2026).
              lazy: item.id !== 'for-you',
              title: item.id === 'my-lists' ? LIBRARY_STAGE_B.page.you.tab : item.label,
              tabBarAccessibilityLabel: item.id === 'my-lists' ? LIBRARY_STAGE_B.page.you.tab : item.label,
              tabBarIcon: ({ color, focused }) => (item.id === 'my-lists'
                ? <TabAvatar focused={focused} />
                : <Icon name={item.icon} size={26} color={String(color)} />),
            }}
          />
        ))}
        {STAGE_B_HIDDEN.map(name => <Tabs.Screen key={name} name={name} options={{ href: null }} />)}
      </Tabs>
      </DescribeButtonProvider>
      </TrailerHostProvider>
    </>
  );
}

export default function AppLayout() {
  return <StageBTabsLayout />;
}
