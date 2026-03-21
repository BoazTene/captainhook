import React from "react";
import { StatusBar } from "expo-status-bar";
import {
  Linking,
  Modal,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  SafeAreaProvider,
  SafeAreaView,
} from "react-native-safe-area-context";
import {
  createEvent,
  deleteEvent,
  fetchAvailablePlugins,
  fetchEventPluginDetails,
  fetchEventsForDay,
  fetchEventsForMonth,
  setEventCompletion,
  updateEvent,
  type ApiEvent,
} from "./lib/events";
import { useExpoPushRegistration } from "./lib/notifications";

const brandIcon = require("./assets/favicon.png");

const weekdayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const urlPattern = /(https?:\/\/[^\s]+)/g;

interface EventModalDetails {
  type: string;
  summary: string;
  fullSession: string[];
}

type EventRepeat = "none" | "daily" | "weekly" | "monthly" | "yearly";

interface CreateTaskFormState {
  name: string;
  description: string;
  plugin: string;
  repeat: EventRepeat;
}

type CalendarDayStatus = "incomplete" | "complete";

const repeatOptions: EventRepeat[] = [
  "none",
  "daily",
  "weekly",
  "monthly",
  "yearly",
];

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

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string");
}

function mapPluginTaskToModalDetails(event: ApiEvent, task: Record<string, unknown>) {
  const sentences = asStringArray(task.sentences);
  const notes = asStringArray(task.notes);
  const sessionPlan = asStringArray(task.session_plan);

  const summaryCandidate =
    (typeof task.summary === "string" && task.summary) ||
    (typeof task.workout === "string" && task.workout) ||
    sentences[0] ||
    notes[0] ||
    event.description ||
    event.name;

  const fullSession =
    sessionPlan.length > 0
      ? sessionPlan
      : [...sentences, ...notes].filter(Boolean);

  return {
    type: typeof task.type === "string" ? task.type : event.repeat,
    summary: summaryCandidate,
    fullSession:
      fullSession.length > 0
        ? fullSession
        : [event.description || "No additional details available."],
  } satisfies EventModalDetails;
}

function renderTextWithLinks(
  text: string,
  textStyle: object,
  linkStyle: object,
  keyPrefix: string,
) {
  return text.split(urlPattern).filter(Boolean).map((part, index) => {
    if (/^https?:\/\/[^\s]+$/.test(part)) {
      return (
        <Text
          key={`${keyPrefix}-link-${index}`}
          style={linkStyle}
          onPress={() => {
            void Linking.openURL(part);
          }}
        >
          {part}
        </Text>
      );
    }

    return (
      <Text key={`${keyPrefix}-text-${index}`} style={textStyle}>
        {part}
      </Text>
    );
  });
}

function toSelectedDateIso(date: Date) {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    9,
    0,
    0,
    0,
  ).toISOString();
}

export default function App() {
  const today = new Date();
  const { status: notificationStatus, retryRegistration } = useExpoPushRegistration();
  const shouldShowNotificationFailure =
    notificationStatus.state === "error" ||
    notificationStatus.state === "denied" ||
    notificationStatus.state === "unsupported";
  const [displayMonth, setDisplayMonth] = React.useState(
    new Date(today.getFullYear(), today.getMonth(), 1),
  );
  const [selectedDate, setSelectedDate] = React.useState(today);
  const [selectedDateEvents, setSelectedDateEvents] = React.useState<ApiEvent[]>([]);
  const [monthEventStatuses, setMonthEventStatuses] = React.useState<
    Map<string, CalendarDayStatus>
  >(
    new Map(),
  );
  const [eventsLoading, setEventsLoading] = React.useState(true);
  const [eventsError, setEventsError] = React.useState<string | null>(null);
  const [refreshKey, setRefreshKey] = React.useState(0);
  const [openEvent, setOpenEvent] = React.useState<ApiEvent | null>(null);
  const [modalDetails, setModalDetails] = React.useState<EventModalDetails | null>(
    null,
  );
  const [modalLoading, setModalLoading] = React.useState(false);
  const [modalError, setModalError] = React.useState<string | null>(null);
  const [completionSaving, setCompletionSaving] = React.useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = React.useState(false);
  const [isCreatingTask, setIsCreatingTask] = React.useState(false);
  const [isDeletingTask, setIsDeletingTask] = React.useState(false);
  const [createTaskError, setCreateTaskError] = React.useState<string | null>(null);
  const [createTaskForm, setCreateTaskForm] = React.useState<CreateTaskFormState>({
    name: "",
    description: "",
    plugin: "none",
    repeat: "none",
  });
  const [editingEvent, setEditingEvent] = React.useState<ApiEvent | null>(null);
  const [availablePlugins, setAvailablePlugins] = React.useState<string[]>([]);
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
        setEventsError(
          error instanceof Error ? error.message : "Failed to load events.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setEventsLoading(false);
        }
      }
    };

    void loadSelectedDateEvents();

    return () => controller.abort();
  }, [selectedDate, refreshKey]);

  React.useEffect(() => {
    const controller = new AbortController();

    const loadMonthEvents = async () => {
      try {
        const events = await fetchEventsForMonth(displayMonth, controller.signal);
        const statuses = new Map<string, CalendarDayStatus>();

        events.forEach((event) => {
          const key = toDateKey(new Date(event.date));
          const currentStatus = statuses.get(key);

          if (currentStatus === "incomplete") {
            return;
          }

          statuses.set(
            key,
            event.completed_at !== null ? "complete" : "incomplete",
          );
        });

        setMonthEventStatuses(statuses);
      } catch {
        if (!controller.signal.aborted) {
          setMonthEventStatuses(new Map());
        }
      }
    };

    void loadMonthEvents();

    return () => controller.abort();
  }, [displayMonth, refreshKey]);

  React.useEffect(() => {
    const controller = new AbortController();

    const loadPlugins = async () => {
      try {
        const plugins = await fetchAvailablePlugins(controller.signal);
        setAvailablePlugins(plugins);
      } catch {
        if (!controller.signal.aborted) {
          setAvailablePlugins([]);
        }
      }
    };

    void loadPlugins();

    return () => controller.abort();
  }, []);

  React.useEffect(() => {
    if (!openEvent?.plugin) {
      setModalDetails(null);
      setModalLoading(false);
      setModalError(null);
      return;
    }

    const controller = new AbortController();

    const loadPluginDetails = async () => {
      setModalLoading(true);
      setModalError(null);

      try {
        const payload = await fetchEventPluginDetails(
          openEvent.id,
          controller.signal,
        );
        setModalDetails(mapPluginTaskToModalDetails(openEvent, payload.task));
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }

        setModalDetails(null);
        setModalError(
          error instanceof Error
            ? error.message
            : "Failed to load plugin details.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setModalLoading(false);
        }
      }
    };

    void loadPluginDetails();

    return () => controller.abort();
  }, [openEvent]);

  const toggleTaskDone = async (event: ApiEvent) => {
    setCompletionSaving(true);
    setEventsError(null);
    setModalError(null);

    try {
      const updatedEvent = await setEventCompletion(
        event.id,
        event.completed_at === null,
        toDateKey(selectedDate),
      );

      setSelectedDateEvents((prev) =>
        prev.map((item) => (item.id === event.id ? updatedEvent : item)),
      );
      setOpenEvent(updatedEvent);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to update completion.";
      setEventsError(message);
      setModalError(message);
    } finally {
      setCompletionSaving(false);
    }
  };

  const openCreateTaskModal = () => {
    setCreateTaskError(null);
    setEditingEvent(null);
    setCreateTaskForm({
      name: "",
      description: "",
      plugin: "none",
      repeat: "none",
    });
    setIsCreateModalOpen(true);
  };

  const openEditTaskModal = (event: ApiEvent) => {
    setCreateTaskError(null);
    setEditingEvent(event);
    setCreateTaskForm({
      name: event.name,
      description: event.description,
      plugin: event.plugin ?? "none",
      repeat: event.repeat,
    });
    setIsCreateModalOpen(true);
  };

  const handleCreateTask = async () => {
    setIsCreatingTask(true);
    setCreateTaskError(null);

    try {
      const payload = {
        name: createTaskForm.name.trim(),
        description: createTaskForm.description.trim(),
        plugin:
          createTaskForm.plugin === "none" ? null : createTaskForm.plugin,
        date: editingEvent?.original_date ?? editingEvent?.date ?? toSelectedDateIso(selectedDate),
        repeat: createTaskForm.repeat,
      };

      await (editingEvent
        ? updateEvent(editingEvent.id, payload)
        : createEvent(payload));
      setIsCreateModalOpen(false);
      setEditingEvent(null);
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setCreateTaskError(
        error instanceof Error
          ? error.message
          : `Failed to ${editingEvent ? "update" : "create"} task.`,
      );
    } finally {
      setIsCreatingTask(false);
    }
  };

  const handleDeleteTask = async (event: ApiEvent) => {
    setIsDeletingTask(true);
    setCreateTaskError(null);
    setModalError(null);

    try {
      await deleteEvent(event.id);
      setOpenEvent(null);
      setIsCreateModalOpen(false);
      setEditingEvent(null);
      setRefreshKey((value) => value + 1);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to delete event.";
      setCreateTaskError(message);
      setModalError(message);
    } finally {
      setIsDeletingTask(false);
    }
  };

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
            {shouldShowNotificationFailure ? (
              <View style={styles.notificationCard}>
                <View style={styles.notificationHeader}>
                  <View style={styles.notificationHeaderTextWrap}>
                    <Text style={styles.notificationLabel}>Push notifications</Text>
                    <Text style={styles.notificationTitle}>Registration failed</Text>
                  </View>
                  <View
                    style={[
                      styles.notificationStateBadge,
                      styles.notificationStateBadgeError,
                    ]}
                  >
                    <Text style={styles.notificationStateBadgeText}>Failed</Text>
                  </View>
                </View>
                <Text style={styles.notificationBody}>
                  {notificationStatus.message}
                </Text>
                {(notificationStatus.state === "error" ||
                  notificationStatus.state === "denied") && (
                  <Pressable
                    onPress={() => void retryRegistration()}
                    style={styles.retryButton}
                  >
                    <Text style={styles.retryButtonText}>Retry setup</Text>
                  </Pressable>
                )}
              </View>
            ) : null}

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
                        (prev) =>
                          new Date(prev.getFullYear(), prev.getMonth() - 1, 1),
                      )
                    }
                    style={styles.navButton}
                  >
                    <Text style={styles.navButtonText}>{"<"}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      setDisplayMonth(
                        (prev) =>
                          new Date(prev.getFullYear(), prev.getMonth() + 1, 1),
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
                      : new Date(
                          displayMonth.getFullYear(),
                          displayMonth.getMonth(),
                          day,
                        );
                  const isSelected =
                    cellDate !== null && isSameDay(cellDate, selectedDate);
                  const isToday = cellDate !== null && isSameDay(cellDate, today);
                  const dayStatus =
                    cellDate !== null
                      ? monthEventStatuses.get(toDateKey(cellDate))
                      : undefined;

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
                      <Text
                        style={[
                          styles.dayText,
                          isSelected && styles.selectedDayText,
                        ]}
                      >
                        {day ?? ""}
                      </Text>
                      {dayStatus ? (
                        <View
                          style={[
                            styles.eventDot,
                            dayStatus === "complete" && styles.completedEventDot,
                            isSelected && styles.selectedEventDot,
                          ]}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.detailsCard}>
              <View style={styles.detailsHeaderRow}>
                <View style={styles.detailsHeaderTextWrap}>
                  <Text style={styles.detailsLabel}>Selected day</Text>
                  <Text style={styles.detailsTitle}>
                    {new Intl.DateTimeFormat("en-US", {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    }).format(selectedDate)}
                  </Text>
                </View>
                <Pressable onPress={openCreateTaskModal} style={styles.addTaskButton}>
                  <Text style={styles.addTaskButtonText}>+ Add task</Text>
                </Pressable>
              </View>
              {eventsLoading ? (
                <Text style={styles.emptyStateText}>Loading events...</Text>
              ) : eventsError ? (
                <Text style={styles.errorText}>{eventsError}</Text>
              ) : selectedDateEvents.length > 0 ? (
                selectedDateEvents.map((event) => (
                  <Pressable
                    key={event.id}
                    onPress={() => setOpenEvent(event)}
                    style={[
                      styles.eventPill,
                      event.completed_at !== null && styles.completedEventPill,
                    ]}
                  >
                    <View style={styles.eventLead}>
                      <View style={styles.eventPillDot} />
                      <View style={styles.eventTextWrap}>
                        <Text style={styles.eventPillText}>{event.name}</Text>
                        {event.description ? (
                          <Text style={styles.eventMetaText}>{event.description}</Text>
                        ) : null}
                        <Text style={styles.eventHintText}>Tap for details</Text>
                      </View>
                    </View>
                    <View style={styles.eventActionWrap}>
                      {event.completed_at !== null ? (
                        <View style={styles.doneBadge}>
                          <Text style={styles.doneBadgeText}>Done</Text>
                        </View>
                      ) : null}
                      <View style={styles.chevronBadge}>
                        <Text style={styles.chevronText}>{">"}</Text>
                      </View>
                    </View>
                  </Pressable>
                ))
              ) : (
                <Text style={styles.emptyStateText}>
                  No scheduled items for this day yet.
                </Text>
              )}
            </View>
          </View>
        </ScrollView>

        <Modal
          visible={openEvent !== null}
          animationType="slide"
          transparent
          onRequestClose={() => setOpenEvent(null)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              {openEvent ? (
                <>
                  <View style={styles.modalHeader}>
                    <View style={styles.modalHeaderTextWrap}>
                      <Text style={styles.modalTitle}>{openEvent.name}</Text>
                      <Text style={styles.modalSubtitle}>
                        {openEvent.plugin ?? "event"} •{" "}
                        {modalDetails?.type ?? openEvent.repeat}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => setOpenEvent(null)}
                      style={styles.closeButton}
                    >
                      <Text style={styles.closeButtonText}>Close</Text>
                    </Pressable>
                  </View>

                  <ScrollView
                    style={styles.modalBody}
                    contentContainerStyle={styles.modalBodyContent}
                  >
                    {modalLoading ? (
                      <Text style={styles.emptyStateText}>
                        Loading full details...
                      </Text>
                    ) : null}
                    {modalError ? (
                      <Text style={styles.errorText}>{modalError}</Text>
                    ) : null}

                    <Text style={styles.modalSummary}>
                      {renderTextWithLinks(
                        modalDetails?.summary || openEvent.description,
                        styles.modalSummary,
                        styles.inlineLinkText,
                        `summary-${openEvent.id}`,
                      )}
                    </Text>

                    <Text style={styles.modalSectionLabel}>Further details</Text>
                    {(modalDetails?.fullSession.length
                      ? modalDetails.fullSession
                      : [openEvent.description || "No additional details available."]
                    ).map((step, index) => (
                      <View key={`${openEvent.id}-step-${index}`} style={styles.stepRow}>
                        <Text style={styles.stepIndex}>{index + 1}.</Text>
                        <Text style={styles.stepText}>
                          {renderTextWithLinks(
                            step,
                            styles.stepText,
                            styles.inlineLinkText,
                            `step-${openEvent.id}-${index}`,
                          )}
                        </Text>
                      </View>
                    ))}
                  </ScrollView>

                  <View style={styles.modalActionsRow}>
                    <Pressable
                      onPress={() => {
                        openEditTaskModal(openEvent);
                        setOpenEvent(null);
                      }}
                      style={styles.secondaryActionButton}
                    >
                      <Text style={styles.secondaryActionButtonText}>Edit</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void handleDeleteTask(openEvent)}
                      disabled={isDeletingTask}
                      style={[
                        styles.destructiveActionButton,
                        isDeletingTask && styles.disabledButton,
                      ]}
                    >
                      <Text style={styles.destructiveActionButtonText}>
                        {isDeletingTask ? "Deleting..." : "Delete"}
                      </Text>
                    </Pressable>
                  </View>

                  <Pressable
                    onPress={() => void toggleTaskDone(openEvent)}
                    disabled={completionSaving}
                    style={[
                      styles.doneButton,
                      openEvent.completed_at !== null && styles.doneButtonActive,
                    ]}
                  >
                    <Text style={styles.doneButtonText}>
                      {completionSaving
                        ? "Saving..."
                        : openEvent.completed_at !== null
                          ? "Marked done"
                          : "Mark done"}
                    </Text>
                  </Pressable>
                </>
              ) : null}
            </View>
          </View>
        </Modal>

        <Modal
          visible={isCreateModalOpen}
          animationType="slide"
          transparent
          onRequestClose={() => setIsCreateModalOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderTextWrap}>
                  <Text style={styles.modalTitle}>
                    {editingEvent ? "Edit task" : "Create task"}
                  </Text>
                  <Text style={styles.modalSubtitle}>
                    {new Intl.DateTimeFormat("en-US", {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                    }).format(
                      editingEvent
                        ? new Date(editingEvent.original_date ?? editingEvent.date)
                        : selectedDate,
                    )}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setIsCreateModalOpen(false);
                    setEditingEvent(null);
                  }}
                  style={styles.closeButton}
                >
                  <Text style={styles.closeButtonText}>Close</Text>
                </Pressable>
              </View>

              <ScrollView
                style={styles.modalBody}
                contentContainerStyle={styles.modalBodyContent}
              >
                <Text style={styles.fieldLabel}>Task name</Text>
                <TextInput
                  value={createTaskForm.name}
                  onChangeText={(value) =>
                    setCreateTaskForm((prev) => ({ ...prev, name: value }))
                  }
                  placeholder="Morning run"
                  placeholderTextColor="#64748b"
                  style={styles.textInput}
                />

                <Text style={styles.fieldLabel}>Description</Text>
                <TextInput
                  value={createTaskForm.description}
                  onChangeText={(value) =>
                    setCreateTaskForm((prev) => ({ ...prev, description: value }))
                  }
                  placeholder="Easy 5k around the neighborhood"
                  placeholderTextColor="#64748b"
                  style={[styles.textInput, styles.textAreaInput]}
                  multiline
                  textAlignVertical="top"
                />

                <Text style={styles.fieldLabel}>Plugin</Text>
                <View style={styles.repeatWrap}>
                  <Pressable
                    onPress={() =>
                      setCreateTaskForm((prev) => ({ ...prev, plugin: "none" }))
                    }
                    style={[
                      styles.repeatChip,
                      createTaskForm.plugin === "none" && styles.repeatChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.repeatChipText,
                        createTaskForm.plugin === "none" &&
                          styles.repeatChipTextActive,
                      ]}
                    >
                      None
                    </Text>
                  </Pressable>
                  {availablePlugins.map((pluginName) => (
                    <Pressable
                      key={pluginName}
                      onPress={() =>
                        setCreateTaskForm((prev) => ({
                          ...prev,
                          plugin: pluginName,
                        }))
                      }
                      style={[
                        styles.repeatChip,
                        createTaskForm.plugin === pluginName &&
                          styles.repeatChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.repeatChipText,
                          createTaskForm.plugin === pluginName &&
                            styles.repeatChipTextActive,
                        ]}
                      >
                        {pluginName}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Text style={styles.fieldLabel}>Repeat</Text>
                <View style={styles.repeatWrap}>
                  {repeatOptions.map((option) => (
                    <Pressable
                      key={option}
                      onPress={() =>
                        setCreateTaskForm((prev) => ({ ...prev, repeat: option }))
                      }
                      style={[
                        styles.repeatChip,
                        createTaskForm.repeat === option && styles.repeatChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.repeatChipText,
                          createTaskForm.repeat === option &&
                            styles.repeatChipTextActive,
                        ]}
                      >
                        {option}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {createTaskError ? (
                  <Text style={styles.errorText}>{createTaskError}</Text>
                ) : null}
              </ScrollView>

              {editingEvent ? (
                <Pressable
                  onPress={() => void handleDeleteTask(editingEvent)}
                  disabled={isDeletingTask}
                  style={[
                    styles.destructiveOutlineButton,
                    isDeletingTask && styles.disabledButton,
                  ]}
                >
                  <Text style={styles.destructiveOutlineButtonText}>
                    {isDeletingTask ? "Deleting..." : "Delete task"}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                onPress={() => void handleCreateTask()}
                disabled={
                  isCreatingTask ||
                  createTaskForm.name.trim().length === 0 ||
                  createTaskForm.description.trim().length === 0
                }
                style={[
                  styles.doneButton,
                  styles.createButton,
                  (isCreatingTask ||
                    createTaskForm.name.trim().length === 0 ||
                    createTaskForm.description.trim().length === 0) &&
                    styles.disabledButton,
                ]}
              >
                <Text style={styles.doneButtonText}>
                  {isCreatingTask
                    ? editingEvent
                      ? "Saving..."
                      : "Creating..."
                    : editingEvent
                      ? "Save changes"
                      : "Create task"}
                </Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#0a121c",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 32,
  },
  contentStack: {
    gap: 18,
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
  card: {
    backgroundColor: "#121d2a",
    borderColor: "#223247",
    borderWidth: 1,
    borderRadius: 20,
    padding: 18,
  },
  notificationCard: {
    backgroundColor: "#121d2a",
    borderColor: "#223247",
    borderWidth: 1,
    borderRadius: 20,
    padding: 18,
  },
  notificationHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 10,
  },
  notificationHeaderTextWrap: {
    flex: 1,
  },
  notificationLabel: {
    color: "#14b8a6",
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.8,
    marginBottom: 6,
    textTransform: "uppercase",
  },
  notificationTitle: {
    color: "#f8fafc",
    fontSize: 20,
    fontWeight: "700",
  },
  notificationBody: {
    color: "#cbd5e1",
    fontSize: 14,
    lineHeight: 21,
  },
  notificationStateBadge: {
    backgroundColor: "#1b2b3e",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  notificationStateBadgeError: {
    backgroundColor: "#7f1d1d",
  },
  notificationStateBadgeText: {
    color: "#f8fafc",
    fontSize: 12,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  retryButton: {
    alignSelf: "flex-start",
    marginTop: 14,
    backgroundColor: "#2563eb",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  retryButtonText: {
    color: "#f8fafc",
    fontSize: 13,
    fontWeight: "800",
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
  completedEventDot: {
    backgroundColor: "#22c55e",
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
  detailsHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 14,
  },
  detailsHeaderTextWrap: {
    flex: 1,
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
  },
  addTaskButton: {
    backgroundColor: "#0f766e",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  addTaskButtonText: {
    color: "#f8fafc",
    fontSize: 13,
    fontWeight: "800",
  },
  eventPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#162232",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#24384c",
  },
  completedEventPill: {
    borderColor: "#0f766e",
  },
  eventLead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
    paddingRight: 12,
  },
  eventPillDot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    backgroundColor: "#60a5fa",
  },
  eventPillText: {
    color: "#e2e8f0",
    fontSize: 15,
    fontWeight: "600",
  },
  doneBadge: {
    backgroundColor: "#0f766e",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  doneBadgeText: {
    color: "#f8fafc",
    fontSize: 12,
    fontWeight: "700",
  },
  eventActionWrap: {
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 8,
  },
  eventTextWrap: {
    flex: 1,
  },
  eventMetaText: {
    color: "#94a3b8",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  eventHintText: {
    color: "#60a5fa",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 8,
    textTransform: "uppercase",
  },
  chevronBadge: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: "#1e3146",
    alignItems: "center",
    justifyContent: "center",
  },
  chevronText: {
    color: "#cbd5e1",
    fontSize: 16,
    fontWeight: "800",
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(3, 7, 18, 0.72)",
    justifyContent: "flex-end",
  },
  modalCard: {
    maxHeight: "82%",
    backgroundColor: "#121d2a",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: "#223247",
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 18,
  },
  modalHeaderTextWrap: {
    flex: 1,
  },
  modalTitle: {
    color: "#f8fafc",
    fontSize: 24,
    fontWeight: "800",
    lineHeight: 30,
  },
  modalSubtitle: {
    color: "#7f94ac",
    fontSize: 14,
    marginTop: 6,
  },
  closeButton: {
    backgroundColor: "#1b2b3e",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  closeButtonText: {
    color: "#e2e8f0",
    fontSize: 13,
    fontWeight: "700",
  },
  modalBody: {
    flexGrow: 0,
  },
  modalBodyContent: {
    paddingBottom: 8,
  },
  modalSummary: {
    color: "#e2e8f0",
    fontSize: 16,
    lineHeight: 24,
    marginBottom: 18,
  },
  modalActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  modalSectionLabel: {
    color: "#14b8a6",
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.8,
    marginBottom: 12,
    textTransform: "uppercase",
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 12,
  },
  stepIndex: {
    color: "#60a5fa",
    fontSize: 14,
    fontWeight: "700",
    width: 18,
  },
  stepText: {
    flex: 1,
    color: "#cbd5e1",
    fontSize: 14,
    lineHeight: 21,
  },
  inlineLinkText: {
    color: "#60a5fa",
    textDecorationLine: "underline",
  },
  doneButton: {
    marginTop: 18,
    backgroundColor: "#2563eb",
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
  },
  doneButtonActive: {
    backgroundColor: "#0f766e",
  },
  createButton: {
    backgroundColor: "#2563eb",
  },
  secondaryActionButton: {
    flex: 1,
    backgroundColor: "#1b2b3e",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
  },
  secondaryActionButtonText: {
    color: "#f8fafc",
    fontSize: 14,
    fontWeight: "800",
  },
  destructiveActionButton: {
    flex: 1,
    backgroundColor: "#7f1d1d",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
  },
  destructiveActionButtonText: {
    color: "#fee2e2",
    fontSize: 14,
    fontWeight: "800",
  },
  disabledButton: {
    opacity: 0.55,
  },
  doneButtonText: {
    color: "#f8fafc",
    fontSize: 15,
    fontWeight: "800",
  },
  fieldLabel: {
    color: "#cbd5e1",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 8,
    marginTop: 4,
    textTransform: "uppercase",
  },
  textInput: {
    backgroundColor: "#162232",
    borderWidth: 1,
    borderColor: "#24384c",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#f8fafc",
    fontSize: 15,
    marginBottom: 16,
  },
  textAreaInput: {
    minHeight: 110,
  },
  destructiveOutlineButton: {
    marginTop: 6,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "#7f1d1d",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
  },
  destructiveOutlineButtonText: {
    color: "#fca5a5",
    fontSize: 14,
    fontWeight: "800",
  },
  repeatWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 12,
  },
  repeatChip: {
    backgroundColor: "#162232",
    borderWidth: 1,
    borderColor: "#24384c",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  repeatChipActive: {
    backgroundColor: "#0f766e",
    borderColor: "#0f766e",
  },
  repeatChipText: {
    color: "#cbd5e1",
    fontSize: 13,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  repeatChipTextActive: {
    color: "#f8fafc",
  },
});
