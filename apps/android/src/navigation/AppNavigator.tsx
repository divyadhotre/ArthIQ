import React from "react";
import { Text } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { LoadingView } from "../components/States";
import { AccountDetailScreen } from "../screens/AccountDetailScreen";
import { AccountsScreen } from "../screens/AccountsScreen";
import { BudgetsAndInsightsScreen } from "../screens/BudgetsAndInsightsScreen";
import { CopilotScreen } from "../screens/CopilotScreen";
import { ImportsScreen } from "../screens/ImportsScreen";
import { LoginScreen } from "../screens/LoginScreen";
import { OverviewScreen } from "../screens/OverviewScreen";
import { RegisterScreen } from "../screens/RegisterScreen";
import { SettingsScreen } from "../screens/SettingsScreen";
import { TransactionDetailScreen } from "../screens/TransactionDetailScreen";
import { TransactionFormModal } from "../screens/TransactionFormModal";
import { TransactionsScreen } from "../screens/TransactionsScreen";
import { useAuth } from "../state/AuthContext";
import { useAndroidTheme } from "../theme/theme";
import type { AuthStackParamList, MainTabParamList, RootStackParamList } from "./types";

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const MainTab = createBottomTabNavigator<MainTabParamList>();
const RootStack = createNativeStackNavigator<RootStackParamList>();

function TabBadgeIcon({ symbol, color }: { symbol: string; color: string }) {
  return <Text style={{ fontSize: 15, color }}>{symbol}</Text>;
}

function MainTabs() {
  const { palette: t } = useAndroidTheme();
  return (
    <MainTab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.brand.primary,
        tabBarInactiveTintColor: t.text.muted,
        tabBarStyle: {
          backgroundColor: t.bg.surface,
          borderTopColor: t.border.default,
        },
      }}
    >
      <MainTab.Screen
        name="Overview"
        component={OverviewScreen}
        options={{
          tabBarIcon: ({ color }) => <TabBadgeIcon symbol="◉" color={color} />,
        }}
      />
      <MainTab.Screen
        name="Transactions"
        component={TransactionsScreen}
        options={{
          tabBarIcon: ({ color }) => <TabBadgeIcon symbol="≡" color={color} />,
        }}
      />
      <MainTab.Screen
        name="Accounts"
        component={AccountsScreen}
        options={{
          tabBarIcon: ({ color }) => <TabBadgeIcon symbol="◫" color={color} />,
        }}
      />
      <MainTab.Screen
        name="Imports"
        component={ImportsScreen}
        options={{
          tabBarIcon: ({ color }) => <TabBadgeIcon symbol="↑" color={color} />,
        }}
      />
      <MainTab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{
          tabBarIcon: ({ color }) => <TabBadgeIcon symbol="⚙" color={color} />,
        }}
      />
    </MainTab.Navigator>
  );
}

export function AppNavigator() {
  const { user, bootstrapping } = useAuth();
  const { palette: t } = useAndroidTheme();

  if (bootstrapping) {
    return <LoadingView label="Restoring encrypted ArthIQ session…" />;
  }

  return (
    <NavigationContainer>
      {!user ? (
        <AuthStack.Navigator
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: t.bg.canvas },
          }}
        >
          <AuthStack.Screen name="Login" component={LoginScreen} />
          <AuthStack.Screen name="Register" component={RegisterScreen} />
        </AuthStack.Navigator>
      ) : (
        <RootStack.Navigator
          screenOptions={{
            headerStyle: { backgroundColor: t.bg.surface },
            headerTintColor: t.text.primary,
            contentStyle: { backgroundColor: t.bg.canvas },
          }}
        >
          <RootStack.Screen
            name="MainTabs"
            component={MainTabs}
            options={{ headerShown: false }}
          />
          <RootStack.Screen
            name="AccountDetail"
            component={AccountDetailScreen}
            options={{ title: "Account Detail" }}
          />
          <RootStack.Screen
            name="TransactionDetail"
            component={TransactionDetailScreen}
            options={{ title: "Transaction Detail" }}
          />
          <RootStack.Screen
            name="TransactionForm"
            component={TransactionFormModal}
            options={{ title: "Ledger Entry", presentation: "modal" }}
          />
          <RootStack.Screen
            name="BudgetsAndInsights"
            component={BudgetsAndInsightsScreen}
            options={{ title: "Budgets & ML Intelligence" }}
          />
          <RootStack.Screen
            name="Copilot"
            component={CopilotScreen}
            options={{ title: "AI Financial Copilot" }}
          />
        </RootStack.Navigator>
      )}
    </NavigationContainer>
  );
}
