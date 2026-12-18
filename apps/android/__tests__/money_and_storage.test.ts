import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import {
  clearSecureSession,
  loadSecureSession,
  saveSecureSession,
} from "../src/storage/tokenStorage";
import { loadOfflineOperations } from "../src/storage/offlineStore";
import { formatIndianMoney, isValidDecimalInput, sumDecimalStrings } from "../src/utils/money";

describe("Android Money Arithmetic & Secure Token Storage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("formats INR values accurately and sums strings without IEEE-754 drift", () => {
    expect(sumDecimalStrings(["0.10", "0.20", "124500.50"])).toBe("124500.8000");
    expect(formatIndianMoney("124500.50", "INR")).toBe("₹1,24,500.50");
    expect(formatIndianMoney("-450.25", "INR")).toBe("-₹450.25");
    expect(formatIndianMoney("1000.00", "INR", { showSign: true, showDecimals: false })).toBe(
      "+₹1,000",
    );
    expect(isValidDecimalInput("450.00")).toBe(true);
    expect(isValidDecimalInput("0.00")).toBe(false);
    expect(isValidDecimalInput("-10.00")).toBe(false);
  });

  it("stores tokens exclusively in SecureStore and initializes empty on fresh install", async () => {
    const empty = await loadSecureSession();
    expect(empty).toEqual({ accessToken: null, refreshToken: null, user: null });
    expect(await loadOfflineOperations("new-user")).toEqual([]);

    const user = {
      id: "u1",
      email: "priya@arthiq.in",
      full_name: "Priya",
      persona_type: "salaried",
      default_currency: "INR",
      timezone: "Asia/Kolkata",
      is_active: true,
      email_verified_at: null,
      cycle_start_day: 1,
      onboarding_completed: true,
    };

    await saveSecureSession({
      accessToken: "jwt-access-secret",
      refreshToken: "rt-rotating-secret",
      user,
    });

    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(3);
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();

    const loaded = await loadSecureSession();
    expect(loaded.accessToken).toBe("jwt-access-secret");
    expect(loaded.refreshToken).toBe("rt-rotating-secret");
    expect(loaded.user?.email).toBe("priya@arthiq.in");

    await clearSecureSession();
    expect(await loadSecureSession()).toEqual({
      accessToken: null,
      refreshToken: null,
      user: null,
    });
  });
});
