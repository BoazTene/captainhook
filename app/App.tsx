import React from "react";
import { StatusBar } from "expo-status-bar";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { fetchEventsForDay, fetchEventsForMonth, type ApiEvent } from "./lib/events";

const brandIcon = require("./assets/favicon.png");
const weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function toDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isSameDay(left: Date, right: Date) {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

function getCalendarCells(date: Date): Array<number | null> {
  const year = date.getFullYear();
  const month = date.getMonth();
  const monthStart = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const mondayFirstOffset = (monthStart.getDay() + 6) % 7;
  const cells: Array<number | null> = [];

  for (let i = 0; i < mondayFirstOffset; i += 1) {
    cells.push(null);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(day);
  }

  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  return cells;
}

export default function App() {
  const today = new Date();
  const [displayMonth, setDisplayMonth] = React.useState(
    new Date(today.getFullYear(), today.getMonth(), 1),
  );
  const [selectedDate, setSelectedDate] = React.useState(today);
  const [selectedDateEvents, setSelectedDateEvents] = React.useState<ApiEvent[]>([]);
  const [monthEventDateKeys, setMonthEventDateKeys] = React.useState<Set<string>>(
    new Set(),
  );
  const [eventsLoading, setEventsLoading] = React.useState(true);
  const [eventsError, setEventsError] = React.useState<string | null>(null);
  const cells = getCalendarCells(displayMonth);

  React.useEffect(() => {
    const controller = new AbortController();

    const loadSelectedDateEvents = async () => {
      setEventsLoading(true);
      setEventsError(null);

      try {
        const events = await fetchEventsForDay(selectedDate, controller.signal);
        setSelectedDateEvents(events);
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }

        setSelectedDateEvents([]);
        setEventsError(error instanceof Error ? error.message : "Failed to load events.");
      } finally {
        if (!controller.signal.aborted) {
          setEventsLoading(false);
        }
      }
    };

    void loadSelectedDateEvents();

    return () => controller.abort();
  }, [selectedDate]);

  React.useEffect(() => {
    const controller = new AbortController();

    const loadMonthEvents = async () => {
      try {
        const events = await fetchEventsForMonth(displayMonth, controller.signal);
        setMonthEventDateKeys(new Set(events.map((event) => toDateKey(new Date(event.date)))));
      } catch {
        if (!controller.signal.aborted) {
          setMonthEventDateKeys(new Set());
        }
      }
    };

    void loadMonthEvents();

    return () => controller.abort();
  }, [displayMonth]);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="light" />
        <View style={styles.hero}>
          <View style={styles.brandRow}>
            <Image source={brandIcon} style={styles.brandIcon} />
            <Text style={styles.brandText}>CaptainHook</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.contentStack}>
            <View style={styles.card}>
              <View style={styles.headerRow}>
                <View>
                  <Text style={styles.monthLabel}>
                    {new Intl.DateTimeFormat("en-US", {
                      month: "long",
                      year: "numeric",
                    }).format(displayMonth)}
                  </Text>
                  <Text style={styles.subtleText}>Pick a date</Text>
                </View>

                <View style={styles.monthActions}>
                  <Pressable
                    onPress={() =>
                      setDisplayMonth(
                        (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1),
                      )
                    }
                    style={styles.navButton}
                  >
                    <Text style={styles.navButtonText}>{"<"}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      setDisplayMonth(
                        (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1),
                      )
                    }
                    style={styles.navButton}
                  >
                    <Text style={styles.navButtonText}>{">"}</Text>
                  </Pressable>
                </View>
              </View>

              <View style={styles.weekdayRow}>
                {weekdayLabels.map((label) => (
                  <Text key={label} style={styles.weekdayText}>
                    {label}
                  </Text>
                ))}
              </View>

              <View style={styles.grid}>
                {cells.map((day, index) => {
                  const cellDate =
                    day === null
                      ? null
                      : new Date(displayMonth.getFullYear(), displayMonth.getMonth(), day);
                  const isSelected = cellDate !== null && isSameDay(cellDate, selectedDate);
                  const isToday = cellDate !== null && isSameDay(cellDate, today);
                  const hasEvents = cellDate !== null && monthEventDateKeys.has(toDateKey(cellDate));

                  return (
                    <Pressable
                      key={`${day ?? "empty"}-${index}`}
                      disabled={cellDate === null}
                      onPress={() => {
                        if (cellDate) {
                          setSelectedDate(cellDate);
                        }
                      }}
                      style={[
                        styles.dayCell,
                        day === null && styles.emptyDayCell,
                        isSelected && styles.selectedDayCell,
                        isToday && !isSelected && styles.todayDayCell,
                      ]}
                    >
                      <Text style={[styles.dayText, isSelected && styles.selectedDayText]}>
                        {day ?? ""}
                      </Text>
                      {hasEvents ? (
                        <View style={[styles.eventDot, isSelected && styles.selectedEventDot]} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.detailsCard}>
              <Text style={styles.detailsLabel}>Selected day</Text>
              <Text style={styles.detailsTitle}>
                {new Intl.DateTimeFormat("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                }).format(selectedDate)}
              </Text>
              {eventsLoading ? (
                <Text style={styles.emptyStateText}>Loading events...</Text>
              ) : eventsError ? (
                <Text style={styles.errorText}>{eventsError}</Text>
              ) : selectedDateEvents.length > 0 ? (
                selectedDateEvents.map((event) => (
                  <View key={event.id} style={styles.eventPill}>
                    <View style={styles.eventPillDot} />
                    <View style={styles.eventTextWrap}>
                      <Text style={styles.eventPillText}>{event.name}</Text>
                      {event.description ? (
                        <Text style={styles.eventMetaText}>{event.description}</Text>
                      ) : null}
                    </View>
                  </View>
                ))
              ) : (
                <Text style={styles.emptyStateText}>No scheduled items for this day yet.</Text>
              )}
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#0a121c",
  },
  hero: {
    paddingTop: 8,
    paddingHorizontal: 24,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#132133",
    backgroundColor: "#0a121c",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  brandIcon: {
    width: 42,
    height: 42,
    borderRadius: 10,
  },
  brandText: {
    color: "#f8fafc",
    fontSize: 30,
    fontWeight: "800",
    lineHeight: 36,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 32,
  },
  contentStack: {
    gap: 18,
  },
  card: {
    backgroundColor: "#121d2a",
    borderColor: "#223247",
    borderWidth: 1,
    borderRadius: 20,
    padding: 18,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 18,
  },
  monthLabel: {
    color: "#f8fafc",
    fontSize: 22,
    fontWeight: "700",
    marginBottom: 4,
  },
  subtleText: {
    color: "#94a3b8",
    fontSize: 14,
  },
  monthActions: {
    flexDirection: "row",
    gap: 10,
  },
  navButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#1b2b3e",
    alignItems: "center",
    justifyContent: "center",
  },
  navButtonText: {
    color: "#e2e8f0",
    fontSize: 20,
    fontWeight: "700",
  },
  weekdayRow: {
    flexDirection: "row",
    marginBottom: 10,
  },
  weekdayText: {
    flex: 1,
    textAlign: "center",
    color: "#7f94ac",
    fontSize: 12,
    fontWeight: "700",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  dayCell: {
    width: "13.2%",
    aspectRatio: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#26384c",
    backgroundColor: "#162232",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  emptyDayCell: {
    backgroundColor: "transparent",
    borderColor: "transparent",
  },
  todayDayCell: {
    borderColor: "#14b8a6",
  },
  selectedDayCell: {
    backgroundColor: "#0f766e",
    borderColor: "#0f766e",
  },
  dayText: {
    color: "#e2e8f0",
    fontSize: 15,
    fontWeight: "600",
  },
  selectedDayText: {
    color: "#f8fafc",
    fontWeight: "700",
  },
  eventDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
    backgroundColor: "#60a5fa",
    marginTop: 5,
  },
  selectedEventDot: {
    backgroundColor: "#f8fafc",
  },
  detailsCard: {
    backgroundColor: "#121d2a",
    borderColor: "#223247",
    borderWidth: 1,
    borderRadius: 20,
    padding: 18,
  },
  detailsLabel: {
    color: "#14b8a6",
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.8,
    marginBottom: 8,
    textTransform: "uppercase",
  },
  detailsTitle: {
    color: "#f8fafc",
    fontSize: 24,
    fontWeight: "700",
    lineHeight: 30,
    marginBottom: 14,
  },
  eventPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#162232",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
  },
  eventPillDot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    backgroundColor: "#60a5fa",
  },
  eventTextWrap: {
    flex: 1,
  },
  eventPillText: {
    color: "#e2e8f0",
    fontSize: 15,
    fontWeight: "600",
  },
  eventMetaText: {
    color: "#94a3b8",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  emptyStateText: {
    color: "#94a3b8",
    fontSize: 15,
    lineHeight: 22,
  },
  errorText: {
    color: "#fca5a5",
    fontSize: 15,
    lineHeight: 22,
  },
});
