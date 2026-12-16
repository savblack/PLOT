import { Tabs, usePathname } from 'expo-router';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import Svg, { Path, Rect, Line, Polyline, Circle } from 'react-native-svg';
import { ICON_PATHS } from '@plot/core/icons.js';
import { useTheme } from '../../contexts/ThemeContext';
import { spacing, fontFamily } from '../../lib/tokens';
import { isMoreView, titleForView, STAGE_B_NAV_ITEMS } from '@plot/core/navigation.js';
import { STAGE_B_ENABLED } from '@plot/core/features.js';
import Icon from '../../components/Icon';
import { TAB_BAR_HEIGHT, tabBarBottom } from '../../lib/tabBar';
import AppIconEntitlement from '../../components/AppIconEntitlement';
import { useDrawer } from '../../contexts/DrawerContext';
import { useAppData } from '../../contexts/AppDataContext';
import { APP_SHELL } from '@plot/core/copy/appShell.js';

function IconHome({ color }: { color: string | any }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
      <Polyline points="9,22 9,12 15,12 15,22" />
    </Svg>
  );
}

function IconCalendar({ color }: { color: any }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={3} y={4} width={18} height={18} rx={2} ry={2} />
      <Line x1={16} y1={2} x2={16} y2={6} />
      <Line x1={8} y1={2} x2={8} y2={6} />
      <Line x1={3} y1={10} x2={21} y2={10} />
    </Svg>
  );
}

function IconLists({ color }: { color: any }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d={ICON_PATHS.bookmark} />
    </Svg>
  );
}

function IconSettings({ color }: { color: any }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={12} cy={12} r={3} />
      <Path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </Svg>
  );
}

function IconMenu({ color }: { color: any }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Line x1={3} y1={6} x2={21} y2={6} />
      <Line x1={3} y1={12} x2={21} y2={12} />
      <Line x1={3} y1={18} x2={21} y2={18} />
    </Svg>
  );
}

// Stage B's bar: clearer glass than the live bar's. The ultra-thin material
// lets the page show through, a faint tint keeps the icons readable on busy
// posters, and a bright top edge reads as light catching glass.
function StageBTabBarBackground() {
  const { resolved } = useTheme();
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
        backgroundColor: dark ? 'rgba(25,25,25,0.4)' : 'rgba(255,252,247,0.62)',
        borderWidth: 1,
        borderColor: dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.75)',
      }]}
    />
  );
}

function TabBarBackground() {
  const { colors, resolved } = useTheme();
  return (
    <BlurView
      intensity={80}
      tint={resolved}
      style={[StyleSheet.absoluteFill, {
        borderRadius: TAB_BAR_HEIGHT / 2,
        overflow: 'hidden',
        backgroundColor: resolved === 'dark' ? 'rgba(25,25,25,0.55)' : 'rgba(244,244,245,0.55)',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
      }]}
    />
  );
}

function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const drawer = useDrawer();
  // More is lit on the pages it opens (Decide, Notifications and the
  // rest), as on web, so the bar always says where you are.
  const pathname = usePathname();
  const moreActive = drawer.isOpen || isMoreView(pathname.split('?')[0].replace(/^\/(\(app\)\/?)?/, ''));

  return (
    <>
      <AppIconEntitlement />
      <Tabs
      screenOptions={{
        headerShown: false,
        // Icon with its name under it, as on web's phone tab bar (Nov 20):
        // icons alone left first-timers guessing.
        tabBarShowLabel: true,
        tabBarLabelStyle: { fontFamily: fontFamily.sansBold, fontSize: 11, marginTop: 1 },
        // Floating glass pill — detached from the edges, content scrolls
        // behind it (screens clear it via TAB_BAR_CLEARANCE).
        tabBarStyle: {
          position: 'absolute',
          marginHorizontal: spacing.xl,
          bottom: tabBarBottom(insets.bottom),
          height: TAB_BAR_HEIGHT,
          borderRadius: TAB_BAR_HEIGHT / 2,
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          elevation: 0,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.12,
          shadowRadius: 16,
        },
        tabBarItemStyle: {
          height: TAB_BAR_HEIGHT,
          // Icon and label together, centred in the pill.
          paddingTop: 8,
          paddingBottom: 6,
        },
        tabBarBackground: () => <TabBarBackground />,
        // The accent's text shade: the active tab now carries a word, and
        // 11px type needs the darker pink to stay readable.
        tabBarActiveTintColor: colors.accentText,
        tabBarInactiveTintColor: colors.textMuted,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Home', tabBarIcon: ({ color }) => <IconHome color={color} /> }}
      />
      <Tabs.Screen
        name="calendar"
        options={{ title: 'Calendar', tabBarIcon: ({ color }) => <IconCalendar color={color} /> }}
      />
      <Tabs.Screen
        name="my-lists"
        options={{ title: titleForView('my-lists'), tabBarIcon: ({ color }) => <IconLists color={color} /> }}
      />
      {/* Same primary items as web: Home, Calendar, Library. History is inside
          Library now; its old screen only redirects there. */}
      <Tabs.Screen name="history" options={{ href: null }} />
      {/* More: the menu, last in the bar as on web. It opens the drawer and
          never navigates, so it is a button in a tab's place. */}
      <Tabs.Screen
        name="menu"
        options={{
          title: APP_SHELL.more,
          tabBarInactiveTintColor: moreActive ? colors.accentText : colors.textMuted,
          tabBarIcon: ({ color }) => <IconMenu color={color} />,
          tabBarButton: ({ children, style }) => (
            <TouchableOpacity style={style} onPress={drawer.open} accessibilityRole="button" accessibilityLabel={APP_SHELL.more} accessibilityState={{ expanded: drawer.isOpen }}>
              {children}
            </TouchableOpacity>
          ),
        }}
      />
      <Tabs.Screen name="profile" options={{ href: null }} />
      <Tabs.Screen name="guide" options={{ href: null }} />
      <Tabs.Screen name="new-releases" options={{ href: null }} />
      <Tabs.Screen name="u/[username]" options={{ href: null }} />
      <Tabs.Screen name="insights" options={{ href: null }} />
      <Tabs.Screen name="settings" options={{ href: null }} />
      <Tabs.Screen name="search"   options={{ href: null }} />
      <Tabs.Screen name="requests" options={{ href: null }} />
      <Tabs.Screen name="notifications" options={{ href: null }} />
      <Tabs.Screen name="tonight" options={{ href: null }} />
      <Tabs.Screen name="watchlist-visibility" options={{ href: null }} />
      <Tabs.Screen name="themes" options={{ href: null }} />
      <Tabs.Screen name="home-layout" options={{ href: null }} />
      <Tabs.Screen name="my-lists-layout" options={{ href: null }} />
      <Tabs.Screen name="app-icon" options={{ href: null }} />
      <Tabs.Screen name="smart-list/[id]" options={{ href: null }} />
      <Tabs.Screen name="smart-lists" options={{ href: null }} />
      <Tabs.Screen name="media/[id]" options={{ href: null }} />
      <Tabs.Screen name="profile-section" options={{ href: null }} />
      <Tabs.Screen name="person/[personId]" options={{ href: null }} />
      <Tabs.Screen name="browse" options={{ href: null }} />
      <Tabs.Screen name="your-people" options={{ href: null }} />
      {/* Stage B's fifth tab (StageBTabsLayout below). Off the bar here; the
          route itself goes Home while STAGE_B_ENABLED is off. */}
      <Tabs.Screen name="for-you" options={{ href: null }} />
      </Tabs>
    </>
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
  // The phone's last tab is the account menu, not Search (Savannah, 16 Dec 2026):
  // Search moved to the top of every screen. The tab opens the menu in place.
  profile: 'profile',
};
// Every other screen in this group stays reachable and off the bar. More is
// gone: what its drawer held is behind the avatar in the header.
const STAGE_B_HIDDEN = [
  'history', 'menu', 'search', 'guide', 'new-releases', 'u/[username]', 'insights', 'settings',
  'requests', 'notifications', 'tonight', 'watchlist-visibility', 'themes', 'home-layout',
  'my-lists-layout', 'app-icon', 'smart-list/[id]', 'smart-lists', 'media/[id]', 'profile-section',
  'person/[personId]', 'browse', 'your-people',
];

// The same five tabs as web, except Search gives its place to the account menu.
const STAGE_B_PHONE_ITEMS = [
  ...STAGE_B_NAV_ITEMS.filter(item => item.id !== 'search'),
  { id: 'profile', label: APP_SHELL.profile, path: '/profile', icon: 'profile' as const },
];

function StageBTabsLayout() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const drawer = useDrawer();
  const { profile, user } = useAppData();
  const styles = StyleSheet.create({
    tabAvatar: { width: 30, height: 30, borderRadius: 15, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentFill },
    tabAvatarImage: { width: 30, height: 30 },
    tabAvatarInitial: { fontFamily: fontFamily.sansBold, fontSize: 14, lineHeight: 30, height: 30, textAlign: 'center', textAlignVertical: 'center', color: colors.onAccentFill },
  });
  const initial = (profile?.first_name || profile?.username || user?.email || '?').charAt(0).toUpperCase();
  return (
    <>
      <AppIconEntitlement />
      <Tabs
        screenOptions={{
          headerShown: false,
          // Icons only (Savannah, 16 Dec 2026). Each tab keeps its name for
          // VoiceOver through tabBarAccessibilityLabel below.
          tabBarShowLabel: false,
          // A floating glass pill, narrower now that there are no words.
          tabBarStyle: {
            position: 'absolute',
            marginHorizontal: spacing.xxl,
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
            shadowColor: '#292924',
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
            listeners={item.id === 'profile' ? { tabPress: (e: { preventDefault: () => void }) => { e.preventDefault(); drawer.open(); } } : undefined}
            options={{
              title: item.label,
              tabBarAccessibilityLabel: item.id === 'profile' ? APP_SHELL.openAccountMenu : item.label,
              // The profile tab is the profile picture (Figma "Profile badge"): the pink disc
              // with the initial, or the photo. Notifications stay on the bell, separate.
              tabBarIcon: ({ color }) => item.id === 'profile'
                ? (
                  <View style={styles.tabAvatar}>
                    {profile?.avatar_url
                      ? <Image source={{ uri: profile.avatar_url }} style={styles.tabAvatarImage} />
                      : <Text style={styles.tabAvatarInitial}>{initial}</Text>}
                  </View>
                )
                : <Icon name={item.icon} size={26} color={String(color)} />,
            }}
          />
        ))}
        {STAGE_B_HIDDEN.map(name => <Tabs.Screen key={name} name={name} options={{ href: null }} />)}
      </Tabs>
    </>
  );
}

export default function AppLayout() {
  return STAGE_B_ENABLED ? <StageBTabsLayout /> : <TabsLayout />;
}
