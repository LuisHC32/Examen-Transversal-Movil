import React, { useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput as RNTextInput,
  View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import DateTimePicker from '@react-native-community/datetimepicker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useTheme } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { useFocusRing } from '../a11y/useFocusRing';
import { AppButton } from '../components/AppButton';
import { AppText } from '../components/AppText';
import { LiveRegion } from '../components/LiveRegion';
import { EVENT_MESSAGES } from '../constants/messages';
import { useEvents } from '../context/EventsContext';
import { usePreferences } from '../context/PreferencesContext';
import { ApiError } from '../services/api';
import { formatDateTimeCL } from '../services/dates';
import { GeoPlace, reverseGeocode, searchLocations } from '../services/geo';
import { AppTheme, MIN_TOUCH } from '../theme/theme';
import {
  EVENT_CATEGORIES,
  EventCategory,
  EventFormInput,
  EventStatus,
  EventVisibility,
  getAllowedTransitions,
  getTimeTransitionBlockReason,
} from '../types/Event';
import type { AppStackParamList } from '../types/navigation';

type Props = NativeStackScreenProps<AppStackParamList, 'EventForm'>;

type FormFieldKey =
  | 'titulo'
  | 'descripcion'
  | 'etiquetas'
  | 'inicio'
  | 'termino'
  | 'lugar'
  | 'cupo'
  | null;

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function parseLocalInput(text: string): Date | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  // Interpretar "AAAA-MM-DD HH:mm" explícitamente en hora local (evita desfase UTC en Hermes)
  const localMatch = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (localMatch) {
    const [, y, m, day, hh, mm, ss] = localMatch;
    const localDate = new Date(
      Number(y),
      Number(m) - 1,
      Number(day),
      Number(hh),
      Number(mm),
      ss ? Number(ss) : 0
    );
    return Number.isNaN(localDate.getTime()) ? null : localDate;
  }
  const normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const EventFormScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme<AppTheme>();
  const insets = useContext(SafeAreaInsetsContext) ?? { top: 0, bottom: 0, left: 0, right: 0 };
  const { preferences } = usePreferences();
  const { getEventById, createEvent, updateEvent, changeStatus } = useEvents();
  const headerRef = useFocusOnMount();
  const backFocus = useFocusRing();
  const searchGeoFocus = useFocusRing();
  const gpsGeoFocus = useFocusRing();

  const existing = route.params?.eventId ? getEventById(route.params.eventId) : undefined;
  const isEditing = Boolean(existing);

  const defaultStart = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const defaultEnd = new Date(defaultStart.getTime() + 2 * 60 * 60 * 1000);

  const [titulo, setTitulo] = useState(existing?.titulo ?? '');
  const [descripcion, setDescripcion] = useState(existing?.descripcion ?? '');
  const [categoria, setCategoria] = useState<EventCategory>(existing?.categoria ?? 'general');
  const [etiquetasText, setEtiquetasText] = useState(existing?.etiquetas.join(', ') ?? '');
  const [startsAtText, setStartsAtText] = useState(
    toLocalInput(existing?.startsAt ?? defaultStart.toISOString())
  );
  const [endsAtText, setEndsAtText] = useState(
    toLocalInput(existing?.endsAt ?? defaultEnd.toISOString())
  );
  const [lugar, setLugar] = useState(existing?.lugar ?? '');
  const [latitude, setLatitude] = useState<number | null>(existing?.latitude ?? null);
  const [longitude, setLongitude] = useState<number | null>(existing?.longitude ?? null);
  const [geoSuggestions, setGeoSuggestions] = useState<GeoPlace[]>([]);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);
  const [searchingGeo, setSearchingGeo] = useState(false);
  const [visibilidad, setVisibilidad] = useState<EventVisibility>(
    existing?.visibilidad ?? 'privado'
  );
  const [selectedStatus, setSelectedStatus] = useState<EventStatus>(
    existing?.estado ?? 'borrador'
  );
  const canToggleDraftPublished =
    !existing || existing.estado === 'borrador' || existing.estado === 'publicado';
  const statusOptions: EventStatus[] = existing
    ? [existing.estado, ...getAllowedTransitions(existing.estado)]
    : ['borrador', 'publicado'];
  const extraPublishedTransitions: EventStatus[] =
    existing?.estado === 'publicado'
      ? getAllowedTransitions('publicado').filter((st) => st !== 'borrador' && st !== 'publicado')
      : [];
  const [cupoText, setCupoText] = useState(existing?.cupo ? String(existing.cupo) : '');
  const hydratedEventIdRef = useRef<string | null>(existing?.id ?? null);

  useEffect(() => {
    if (existing && hydratedEventIdRef.current !== existing.id) {
      hydratedEventIdRef.current = existing.id;
      setTitulo(existing.titulo);
      setDescripcion(existing.descripcion);
      setCategoria(existing.categoria);
      setEtiquetasText(existing.etiquetas.join(', '));
      setStartsAtText(toLocalInput(existing.startsAt));
      setEndsAtText(toLocalInput(existing.endsAt));
      setLugar(existing.lugar ?? '');
      setLatitude(existing.latitude ?? null);
      setLongitude(existing.longitude ?? null);
      setVisibilidad(existing.visibilidad);
      setSelectedStatus(existing.estado);
      setCupoText(existing.cupo ? String(existing.cupo) : '');
    }
  }, [existing]);
  const [focusedField, setFocusedField] = useState<FormFieldKey>(null);

  const [pickerTarget, setPickerTarget] = useState<'start' | 'end' | null>(null);
  const [pickerMode, setPickerMode] = useState<'date' | 'time'>('date');

  const [tituloError, setTituloError] = useState<string | null>(null);
  const [datesError, setDatesError] = useState<string | null>(null);
  const [tagsError, setTagsError] = useState<string | null>(null);
  const [cupoError, setCupoError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const subtleBorderColor = theme.custom.altoContraste
    ? theme.colors.outline
    : theme.colors.outlineVariant;
  const cardRadius = theme.custom.altoContraste ? 12 : 24;
  const fieldRadius = theme.custom.altoContraste ? 8 : 12;

  const webInputStyle =
    Platform.OS === 'web'
      ? ({ outlineStyle: 'none', outlineWidth: 0 } as Record<string, unknown>)
      : undefined;

  const getFieldBoxStyle = (field: Exclude<FormFieldKey, null>, hasError = false) => {
    const isFocused = focusedField === field;
    return [
      styles.inputBox,
      {
        backgroundColor: theme.colors.surface,
        borderRadius: fieldRadius,
        borderColor: hasError
          ? theme.colors.error
          : isFocused
            ? theme.colors.primary
            : theme.colors.outline,
        borderWidth: hasError || isFocused ? 2 : theme.custom.borderWidth,
      },
    ];
  };

  const validateAndBuild = (): EventFormInput | null => {
    setFormError(null);
    let ok = true;

    const cleanTitle = titulo.trim();
    if (!cleanTitle || cleanTitle.length > 120) {
      setTituloError('El título debe tener entre 1 y 120 caracteres.');
      ok = false;
    } else {
      setTituloError(null);
    }

    const startDate = parseLocalInput(startsAtText);
    const endDate = parseLocalInput(endsAtText);
    if (!startDate || !endDate) {
      setDatesError('Ingresa fechas válidas en formato AAAA-MM-DD HH:mm.');
      ok = false;
    } else if (endDate.getTime() <= startDate.getTime()) {
      setDatesError('La fecha de término debe ser posterior a la fecha de inicio.');
      ok = false;
    } else if (endDate.getTime() - startDate.getTime() > 30 * 24 * 3600 * 1000) {
      setDatesError('La duración del evento no puede superar los 30 días.');
      ok = false;
    } else {
      setDatesError(null);
    }

    const tags = etiquetasText
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    if (tags.length > 8 || tags.some((t) => t.length > 30)) {
      setTagsError('Máximo 8 etiquetas, cada una de hasta 30 caracteres.');
      ok = false;
    } else {
      setTagsError(null);
    }

    let cupo: number | null = null;
    if (cupoText.trim().length > 0) {
      const parsed = Number(cupoText.trim());
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100000) {
        setCupoError('El cupo debe ser un número entero entre 1 y 100000.');
        ok = false;
      } else {
        setCupoError(null);
        cupo = parsed;
      }
    } else {
      setCupoError(null);
    }

    if (!ok || !startDate || !endDate) {
      setFormError('Corrige los campos marcados antes de guardar.');
      return null;
    }

    return {
      titulo: cleanTitle,
      descripcion: descripcion.trim(),
      categoria,
      etiquetas: tags,
      startsAt: startDate.toISOString(),
      endsAt: endDate.toISOString(),
      zonaHoraria: preferences.zonaHoraria || 'America/Santiago',
      lugar: lugar.trim() || null,
      latitude,
      longitude,
      visibilidad,
      cupo,
    };
  };

  const handleSearchLocation = async () => {
    const q = lugar.trim();
    if (q.length < 3) {
      setGeoNotice('Escribe al menos 3 caracteres para buscar una ubicación.');
      return;
    }
    setGeoNotice(null);
    setSearchingGeo(true);
    try {
      const res = await searchLocations(q);
      setGeoSuggestions(res.resultados);
      if (res.fuente === 'no_disponible') {
        setGeoNotice(
          'El servicio de búsqueda de mapas no está disponible ahora. Puedes conservar la dirección escrita a mano.'
        );
      } else if (res.resultados.length === 0) {
        setGeoNotice('No se encontraron resultados. Puedes guardar el lugar escrito manualmente.');
      }
    } finally {
      setSearchingGeo(false);
    }
  };

  const handleUseCurrentLocation = async () => {
    setGeoNotice(null);
    setSearchingGeo(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setGeoNotice('Permiso de ubicación denegado. Puedes escribir la dirección a mano.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({});
      setLatitude(pos.coords.latitude);
      setLongitude(pos.coords.longitude);
      const rev = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
      if (rev.resultados[0]) {
        setLugar(rev.resultados[0].nombre);
      } else if (!lugar.trim()) {
        setLugar(
          `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`
        );
      }
    } catch {
      setGeoNotice('No se pudo obtener la ubicación actual.');
    } finally {
      setSearchingGeo(false);
    }
  };

  const handleSubmit = async () => {
    const input = validateAndBuild();
    if (!input) return;

    if (isEditing && existing && selectedStatus !== existing.estado) {
      const timeBlockReason = getTimeTransitionBlockReason(selectedStatus, input.startsAt);
      if (timeBlockReason) {
        setFormError(timeBlockReason);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isEditing && existing) {
        await updateEvent(existing.id, input);
        if (selectedStatus !== existing.estado) {
          await changeStatus(existing.id, selectedStatus);
        }
      } else {
        const created = await createEvent(input);
        if (selectedStatus !== 'borrador') {
          await changeStatus(created.id, selectedStatus);
        }
      }
      navigation.goBack();
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo guardar el evento. Inténtalo nuevamente.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openPicker = (target: 'start' | 'end', mode: 'date' | 'time') => {
    setPickerTarget(target);
    setPickerMode(mode);
  };

  const activePickerDate =
    pickerTarget === 'end'
      ? parseLocalInput(endsAtText) ?? defaultEnd
      : parseLocalInput(startsAtText) ?? defaultStart;

  const parsedStartPreview = parseLocalInput(startsAtText);
  const inputFontSize = theme.fonts.bodyMedium.fontSize ?? 14;

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Contextual Sticky Top App Bar */}
      <View
        style={[
          styles.topAppBarOuter,
          {
            backgroundColor: theme.colors.background,
            borderBottomColor: subtleBorderColor,
            borderBottomWidth: theme.custom.borderWidth,
            paddingTop: 10 + insets.top,
          },
        ]}
      >
        <View style={styles.topAppBarInner}>
          <Pressable
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Volver"
            testID="event-form-back"
            {...backFocus.focusHandlers}
            style={({ pressed }) => [
              styles.backButton,
              {
                backgroundColor: pressed ? theme.custom.surfaceContainer : 'transparent',
              },
              backFocus.focusRingStyle,
            ]}
          >
            <MaterialCommunityIcons
              name="arrow-left"
              size={22}
              color={theme.colors.onSurface}
              accessible={false}
              importantForAccessibility="no"
            />
          </Pressable>

          <AppText
            ref={headerRef as never}
            variant="titleLarge"
            accessibilityRole="header"
            numberOfLines={1}
            style={[styles.topBarTitle, { color: theme.colors.onSurface }]}
          >
            {isEditing ? EVENT_MESSAGES.editTitle : EVENT_MESSAGES.createTitle}
          </AppText>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 32 + insets.bottom },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {formError ? (
          <LiveRegion
            message={formError}
            visible
            politeness="assertive"
            tone="error"
            testID="event-form-error"
          />
        ) : null}

        {/* Card 1: Información general */}
        <View
          accessibilityLabel="Información general"
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface,
              borderColor: subtleBorderColor,
              borderWidth: theme.custom.borderWidth,
              borderRadius: cardRadius,
            },
          ]}
        >
          {/* Título */}
          <View style={styles.fieldGroup}>
            <AppText
              variant="labelMedium"
              style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
            >
              Título del evento *
            </AppText>
            <View style={getFieldBoxStyle('titulo', Boolean(tituloError))}>
              <RNTextInput
                value={titulo}
                onChangeText={(text) => {
                  setTitulo(text);
                  if (tituloError) setTituloError(null);
                }}
                onFocus={() => setFocusedField('titulo')}
                onBlur={() => setFocusedField((prev) => (prev === 'titulo' ? null : prev))}
                placeholder="Título del evento *"
                placeholderTextColor={theme.custom.placeholderColor}
                accessibilityLabel="Título del evento"
                testID="event-title-input"
                allowFontScaling
                style={[
                  styles.textInput,
                  { color: theme.colors.onSurface, fontSize: inputFontSize },
                  webInputStyle,
                ]}
              />
            </View>
            {tituloError ? (
              <AppText
                variant="bodySmall"
                accessibilityLiveRegion="polite"
                style={[styles.errorText, { color: theme.colors.error }]}
              >
                {tituloError}
              </AppText>
            ) : null}
          </View>

          {/* Descripción */}
          <View style={styles.fieldGroup}>
            <AppText
              variant="labelMedium"
              style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
            >
              Descripción
            </AppText>
            <View style={[getFieldBoxStyle('descripcion'), styles.multilineBox]}>
              <RNTextInput
                value={descripcion}
                onChangeText={setDescripcion}
                onFocus={() => setFocusedField('descripcion')}
                onBlur={() =>
                  setFocusedField((prev) => (prev === 'descripcion' ? null : prev))
                }
                placeholder="Descripción"
                placeholderTextColor={theme.custom.placeholderColor}
                accessibilityLabel="Descripción del evento"
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                testID="event-description-input"
                allowFontScaling
                style={[
                  styles.textInput,
                  styles.multilineInput,
                  { color: theme.colors.onSurface, fontSize: inputFontSize },
                  webInputStyle,
                ]}
              />
            </View>
          </View>

          {/* Categoría */}
          <View style={styles.fieldGroup}>
            <AppText
              variant="labelMedium"
              style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
            >
              Categoría
            </AppText>
            <View style={styles.categoryWrap}>
              {EVENT_CATEGORIES.map((cat) => {
                const selected = categoria === cat;
                const label = EVENT_MESSAGES.categoryLabels[cat];
                return (
                  <Pressable
                    key={cat}
                    onPress={() => setCategoria(cat)}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected }}
                    testID={`form-cat-${cat}`}
                    style={({ pressed }) => [
                      styles.categoryChip,
                      {
                        backgroundColor: selected
                          ? theme.colors.primary
                          : pressed
                            ? theme.custom.surfaceContainer
                            : theme.custom.surfaceContainerLow,
                        borderColor: selected ? theme.colors.primary : subtleBorderColor,
                        borderWidth: selected
                          ? theme.custom.altoContraste
                            ? 2
                            : 0
                          : theme.custom.borderWidth,
                      },
                    ]}
                  >
                    <AppText
                      variant="labelMedium"
                      style={[
                        styles.chipLabel,
                        {
                          color: selected
                            ? theme.colors.onPrimary
                            : theme.colors.onSurface,
                        },
                      ]}
                    >
                      {label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Etiquetas */}
          <View style={styles.fieldGroup}>
            <AppText
              variant="labelMedium"
              style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
            >
              Etiquetas (separadas por coma)
            </AppText>
            <View style={getFieldBoxStyle('etiquetas', Boolean(tagsError))}>
              <RNTextInput
                value={etiquetasText}
                onChangeText={(text) => {
                  setEtiquetasText(text);
                  if (tagsError) setTagsError(null);
                }}
                onFocus={() => setFocusedField('etiquetas')}
                onBlur={() => setFocusedField((prev) => (prev === 'etiquetas' ? null : prev))}
                placeholder="Etiquetas (separadas por coma)"
                placeholderTextColor={theme.custom.placeholderColor}
                accessibilityLabel="Etiquetas separadas por coma"
                testID="event-tags-input"
                allowFontScaling
                style={[
                  styles.textInput,
                  { color: theme.colors.onSurface, fontSize: inputFontSize },
                  webInputStyle,
                ]}
              />
            </View>
            {tagsError ? (
              <AppText
                variant="bodySmall"
                accessibilityLiveRegion="polite"
                style={[styles.errorText, { color: theme.colors.error }]}
              >
                {tagsError}
              </AppText>
            ) : null}
          </View>
        </View>

        {/* Card 2: Fecha y horario */}
        <View
          accessibilityLabel="Fecha y horario"
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface,
              borderColor: subtleBorderColor,
              borderWidth: theme.custom.borderWidth,
              borderRadius: cardRadius,
            },
          ]}
        >
          {/* Inicio */}
          <View style={styles.fieldGroup}>
            <AppText
              variant="labelMedium"
              style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
            >
              Inicio (AAAA-MM-DD HH:mm) *
            </AppText>
            <View style={getFieldBoxStyle('inicio', Boolean(datesError))}>
              <RNTextInput
                value={startsAtText}
                onChangeText={(text) => {
                  setStartsAtText(text);
                  if (datesError) setDatesError(null);
                }}
                onFocus={() => setFocusedField('inicio')}
                onBlur={() => setFocusedField((prev) => (prev === 'inicio' ? null : prev))}
                placeholder="Inicio (AAAA-MM-DD HH:mm) *"
                placeholderTextColor={theme.custom.placeholderColor}
                accessibilityLabel="Fecha y hora de inicio"
                testID="event-start-input"
                allowFontScaling
                style={[
                  styles.textInput,
                  styles.tabularText,
                  { color: theme.colors.onSurface, fontSize: inputFontSize },
                  webInputStyle,
                ]}
              />
            </View>
            {Platform.OS !== 'web' ? (
              <View style={styles.twoColButtons}>
                <Pressable
                  onPress={() => openPicker('start', 'date')}
                  accessibilityRole="button"
                  accessibilityLabel="Elegir fecha de inicio"
                  testID="event-start-date-btn"
                  style={({ pressed }) => [
                    styles.secondaryActionBtn,
                    {
                      backgroundColor: pressed
                        ? theme.custom.surfaceContainer
                        : theme.custom.surfaceContainerLow,
                      borderColor: subtleBorderColor,
                      borderWidth: theme.custom.borderWidth,
                    },
                  ]}
                >
                  <MaterialCommunityIcons
                    name="calendar-outline"
                    size={16}
                    color={theme.colors.primary}
                    accessible={false}
                    importantForAccessibility="no"
                  />
                  <AppText
                    variant="labelMedium"
                    style={[styles.actionBtnLabel, { color: theme.colors.onSurface }]}
                  >
                    Fecha inicio
                  </AppText>
                </Pressable>
                <Pressable
                  onPress={() => openPicker('start', 'time')}
                  accessibilityRole="button"
                  accessibilityLabel="Elegir hora de inicio"
                  testID="event-start-time-btn"
                  style={({ pressed }) => [
                    styles.secondaryActionBtn,
                    {
                      backgroundColor: pressed
                        ? theme.custom.surfaceContainer
                        : theme.custom.surfaceContainerLow,
                      borderColor: subtleBorderColor,
                      borderWidth: theme.custom.borderWidth,
                    },
                  ]}
                >
                  <MaterialCommunityIcons
                    name="clock-outline"
                    size={16}
                    color={theme.colors.primary}
                    accessible={false}
                    importantForAccessibility="no"
                  />
                  <AppText
                    variant="labelMedium"
                    style={[styles.actionBtnLabel, { color: theme.colors.onSurface }]}
                  >
                    Hora inicio
                  </AppText>
                </Pressable>
              </View>
            ) : null}
          </View>

          {/* Término */}
          <View style={styles.fieldGroup}>
            <AppText
              variant="labelMedium"
              style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
            >
              Término (AAAA-MM-DD HH:mm) *
            </AppText>
            <View style={getFieldBoxStyle('termino', Boolean(datesError))}>
              <RNTextInput
                value={endsAtText}
                onChangeText={(text) => {
                  setEndsAtText(text);
                  if (datesError) setDatesError(null);
                }}
                onFocus={() => setFocusedField('termino')}
                onBlur={() => setFocusedField((prev) => (prev === 'termino' ? null : prev))}
                placeholder="Término (AAAA-MM-DD HH:mm) *"
                placeholderTextColor={theme.custom.placeholderColor}
                accessibilityLabel="Fecha y hora de término"
                testID="event-end-input"
                allowFontScaling
                style={[
                  styles.textInput,
                  styles.tabularText,
                  { color: theme.colors.onSurface, fontSize: inputFontSize },
                  webInputStyle,
                ]}
              />
            </View>
            {Platform.OS !== 'web' ? (
              <View style={styles.twoColButtons}>
                <Pressable
                  onPress={() => openPicker('end', 'date')}
                  accessibilityRole="button"
                  accessibilityLabel="Elegir fecha de término"
                  testID="event-end-date-btn"
                  style={({ pressed }) => [
                    styles.secondaryActionBtn,
                    {
                      backgroundColor: pressed
                        ? theme.custom.surfaceContainer
                        : theme.custom.surfaceContainerLow,
                      borderColor: subtleBorderColor,
                      borderWidth: theme.custom.borderWidth,
                    },
                  ]}
                >
                  <MaterialCommunityIcons
                    name="calendar-outline"
                    size={16}
                    color={theme.colors.primary}
                    accessible={false}
                    importantForAccessibility="no"
                  />
                  <AppText
                    variant="labelMedium"
                    style={[styles.actionBtnLabel, { color: theme.colors.onSurface }]}
                  >
                    Fecha término
                  </AppText>
                </Pressable>
                <Pressable
                  onPress={() => openPicker('end', 'time')}
                  accessibilityRole="button"
                  accessibilityLabel="Elegir hora de término"
                  testID="event-end-time-btn"
                  style={({ pressed }) => [
                    styles.secondaryActionBtn,
                    {
                      backgroundColor: pressed
                        ? theme.custom.surfaceContainer
                        : theme.custom.surfaceContainerLow,
                      borderColor: subtleBorderColor,
                      borderWidth: theme.custom.borderWidth,
                    },
                  ]}
                >
                  <MaterialCommunityIcons
                    name="clock-outline"
                    size={16}
                    color={theme.colors.primary}
                    accessible={false}
                    importantForAccessibility="no"
                  />
                  <AppText
                    variant="labelMedium"
                    style={[styles.actionBtnLabel, { color: theme.colors.onSurface }]}
                  >
                    Hora término
                  </AppText>
                </Pressable>
              </View>
            ) : null}
          </View>

          {datesError ? (
            <AppText
              variant="bodySmall"
              accessibilityLiveRegion="polite"
              style={[styles.errorText, { color: theme.colors.error }]}
            >
              {datesError}
            </AppText>
          ) : parsedStartPreview ? (
            <View
              style={[
                styles.previewBanner,
                {
                  backgroundColor: theme.custom.surfaceContainerLow,
                  borderRadius: theme.custom.altoContraste ? 8 : 16,
                  borderColor: theme.custom.altoContraste
                    ? theme.colors.outline
                    : 'transparent',
                  borderWidth: theme.custom.altoContraste ? theme.custom.borderWidth : 0,
                },
              ]}
            >
              <MaterialCommunityIcons
                name="clock-outline"
                size={18}
                color={theme.colors.primary}
                accessible={false}
                importantForAccessibility="no"
              />
              <AppText
                variant="bodySmall"
                style={[
                  styles.previewText,
                  styles.tabularText,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                Vista previa inicio: {formatDateTimeCL(parsedStartPreview.toISOString())}
              </AppText>
            </View>
          ) : null}

          {pickerTarget && Platform.OS !== 'web' ? (
            <DateTimePicker
              value={activePickerDate}
              mode={pickerMode}
              is24Hour
              onChange={(_ev, selectedDate) => {
                setPickerTarget(null);
                if (selectedDate) {
                  if (pickerTarget === 'start') {
                    setStartsAtText(toLocalInput(selectedDate.toISOString()));
                  } else {
                    setEndsAtText(toLocalInput(selectedDate.toISOString()));
                  }
                }
              }}
            />
          ) : null}
        </View>

        {/* Card 3: Ubicación */}
        <View
          accessibilityLabel="Ubicación"
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface,
              borderColor: subtleBorderColor,
              borderWidth: theme.custom.borderWidth,
              borderRadius: cardRadius,
            },
          ]}
        >
          <View style={styles.fieldGroup}>
            <AppText
              variant="labelMedium"
              style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
            >
              Lugar o dirección
            </AppText>
            <View style={getFieldBoxStyle('lugar')}>
              <RNTextInput
                value={lugar}
                onChangeText={(text) => {
                  setLugar(text);
                  setGeoSuggestions([]);
                }}
                onFocus={() => setFocusedField('lugar')}
                onBlur={() => setFocusedField((prev) => (prev === 'lugar' ? null : prev))}
                placeholder="Lugar o dirección"
                placeholderTextColor={theme.custom.placeholderColor}
                accessibilityLabel="Lugar o dirección del evento"
                testID="event-location-input"
                allowFontScaling
                style={[
                  styles.textInput,
                  { color: theme.colors.onSurface, fontSize: inputFontSize },
                  webInputStyle,
                ]}
              />
            </View>
          </View>

          <View style={styles.twoColButtons}>
            <Pressable
              onPress={() => void handleSearchLocation()}
              disabled={searchingGeo}
              accessibilityRole="button"
              accessibilityLabel="Buscar ubicación"
              accessibilityState={{ disabled: searchingGeo, busy: searchingGeo }}
              testID="event-geo-search-btn"
              {...searchGeoFocus.focusHandlers}
              style={({ pressed }) => [
                styles.geoActionBtn,
                {
                  backgroundColor: pressed
                    ? theme.custom.surfaceContainerLow
                    : theme.colors.surface,
                  borderColor: subtleBorderColor,
                  borderWidth: theme.custom.borderWidth,
                  opacity: searchingGeo ? 0.6 : 1,
                },
                searchGeoFocus.focusRingStyle,
              ]}
            >
              {searchingGeo ? (
                <ActivityIndicator size="small" color={theme.colors.primary} />
              ) : (
                <MaterialCommunityIcons
                  name="magnify"
                  size={18}
                  color={theme.colors.primary}
                  accessible={false}
                  importantForAccessibility="no"
                />
              )}
              <AppText
                variant="labelMedium"
                style={[styles.actionBtnLabel, { color: theme.colors.onSurface }]}
              >
                Buscar ubicación
              </AppText>
            </Pressable>

            <Pressable
              onPress={() => void handleUseCurrentLocation()}
              disabled={searchingGeo}
              accessibilityRole="button"
              accessibilityLabel="Usar mi ubicación"
              accessibilityState={{ disabled: searchingGeo, busy: searchingGeo }}
              testID="event-geo-gps-btn"
              {...gpsGeoFocus.focusHandlers}
              style={({ pressed }) => [
                styles.geoActionBtn,
                {
                  backgroundColor: theme.colors.secondaryContainer,
                  borderColor: theme.custom.altoContraste
                    ? theme.colors.outline
                    : 'transparent',
                  borderWidth: theme.custom.altoContraste ? theme.custom.borderWidth : 0,
                  opacity: searchingGeo ? 0.6 : pressed ? 0.88 : 1,
                },
                gpsGeoFocus.focusRingStyle,
              ]}
            >
              <MaterialCommunityIcons
                name="crosshairs-gps"
                size={18}
                color={theme.colors.onSecondaryContainer}
                accessible={false}
                importantForAccessibility="no"
              />
              <AppText
                variant="labelMedium"
                style={[
                  styles.actionBtnLabel,
                  { color: theme.colors.onSecondaryContainer },
                ]}
              >
                Usar mi ubicación
              </AppText>
            </Pressable>
          </View>

          {geoNotice ? (
            <AppText
              variant="bodySmall"
              accessibilityLiveRegion="polite"
              style={{ color: theme.colors.onSurfaceVariant }}
            >
              {geoNotice}
            </AppText>
          ) : null}

          {latitude !== null && longitude !== null ? (
            <View
              style={[
                styles.previewBanner,
                {
                  backgroundColor: theme.custom.surfaceContainerLow,
                  borderRadius: theme.custom.altoContraste ? 8 : 14,
                },
              ]}
            >
              <MaterialCommunityIcons
                name="map-marker-check-outline"
                size={18}
                color={theme.colors.primary}
                accessible={false}
                importantForAccessibility="no"
              />
              <AppText
                variant="bodySmall"
                style={[
                  styles.previewText,
                  styles.tabularText,
                  { color: theme.colors.onSurfaceVariant },
                ]}
              >
                Coordenadas seleccionadas: {latitude.toFixed(4)}, {longitude.toFixed(4)}
              </AppText>
            </View>
          ) : null}

          {geoSuggestions.length > 0 ? (
            <View style={styles.suggestionsList}>
              {geoSuggestions.map((place, idx) => (
                <Pressable
                  key={`${place.latitude}-${place.longitude}-${idx}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Seleccionar lugar ${place.nombre}`}
                  onPress={() => {
                    setLugar(place.nombre);
                    setLatitude(place.latitude);
                    setLongitude(place.longitude);
                    setGeoSuggestions([]);
                  }}
                  style={({ pressed }) => [
                    styles.suggestionItem,
                    {
                      backgroundColor: pressed
                        ? theme.custom.surfaceContainer
                        : theme.custom.surfaceContainerLow,
                      borderColor: subtleBorderColor,
                      borderWidth: theme.custom.borderWidth,
                      borderRadius: fieldRadius,
                    },
                  ]}
                >
                  <MaterialCommunityIcons
                    name="map-marker-outline"
                    size={18}
                    color={theme.colors.primary}
                    accessible={false}
                    importantForAccessibility="no"
                  />
                  <AppText
                    variant="bodyMedium"
                    style={[styles.suggestionText, { color: theme.colors.onSurface }]}
                  >
                    {place.nombre}
                  </AppText>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        {/* Card 4: Estado, visibilidad y cupo */}
        <View
          accessibilityLabel="Estado, visibilidad y cupo"
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface,
              borderColor: subtleBorderColor,
              borderWidth: theme.custom.borderWidth,
              borderRadius: cardRadius,
            },
          ]}
        >
          {/* Estado del evento */}
          <View style={styles.fieldGroup}>
            <AppText
              variant="labelMedium"
              style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
            >
              Estado del evento
            </AppText>
            {canToggleDraftPublished ? (
              <>
                <View
                  style={[
                    styles.segmentedTrack,
                    {
                      backgroundColor: theme.custom.surfaceContainerLow,
                      borderColor: subtleBorderColor,
                      borderWidth: theme.custom.borderWidth,
                    },
                  ]}
                >
                  {(['borrador', 'publicado'] as const).map((st) => {
                    const selected = selectedStatus === st;
                    const label = EVENT_MESSAGES.statusLabels[st];
                    const draftBlocked =
                      st === 'borrador' &&
                      existing?.estado === 'publicado' &&
                      existing.asistentesConfirmados > 0;
                    return (
                      <Pressable
                        key={st}
                        disabled={draftBlocked}
                        onPress={() => {
                          if (!draftBlocked) setSelectedStatus(st);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Estado ${label}`}
                        accessibilityState={{ selected, disabled: draftBlocked }}
                        testID={`form-status-${st}`}
                        style={({ pressed }) => [
                          styles.segmentOption,
                          {
                            backgroundColor: selected
                              ? theme.colors.primary
                              : draftBlocked
                                ? theme.colors.surfaceDisabled
                                : pressed
                                  ? theme.custom.surfaceContainer
                                  : 'transparent',
                            opacity: draftBlocked ? 0.65 : 1,
                          },
                        ]}
                      >
                        <AppText
                          variant="labelMedium"
                          style={[
                            styles.chipLabel,
                            {
                              color: selected
                                ? theme.colors.onPrimary
                                : draftBlocked
                                  ? theme.colors.onSurfaceDisabled
                                  : theme.colors.onSurfaceVariant,
                            },
                          ]}
                        >
                          {label}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
                <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  {selectedStatus === 'publicado'
                    ? isEditing
                      ? 'El evento estará publicado con recordatorios y confirmaciones activas.'
                      : 'Se creará y publicará de inmediato para activar recordatorios y confirmaciones.'
                    : selectedStatus === 'borrador'
                      ? 'En borrador solo tú puedes verlo y no envía recordatorios. Puedes publicarlo cuando quieras.'
                      : selectedStatus === 'suspendido'
                        ? 'El evento pasará a Suspendido al guardar: seguirá visible, pero sin nuevas confirmaciones ni recordatorios.'
                        : selectedStatus === 'en_curso'
                          ? 'El evento pasará a En curso al guardar.'
                          : selectedStatus === 'cancelado'
                            ? 'El evento pasará a Cancelado al guardar y quedará de solo lectura.'
                            : 'El evento pasará a Finalizado al guardar y quedará de solo lectura.'}
                </AppText>
                {existing?.estado === 'publicado' && existing.asistentesConfirmados > 0 ? (
                  <AppText
                    variant="bodySmall"
                    testID="form-status-reason-borrador"
                    style={{ color: theme.colors.onSurfaceVariant }}
                  >
                    Borrador: No se puede volver a borrador porque ya hay asistentes confirmados.
                  </AppText>
                ) : null}
                {extraPublishedTransitions.length > 0 ? (
                  <View style={styles.extraTransitionsBlock}>
                    <AppText
                      variant="labelMedium"
                      style={[styles.fieldLabel, { color: theme.colors.onSurfaceVariant }]}
                    >
                      Otras transiciones permitidas
                    </AppText>
                    <View style={styles.categoryWrap}>
                      {extraPublishedTransitions.map((st) => {
                        const selected = selectedStatus === st;
                        const label = EVENT_MESSAGES.statusLabels[st];
                        const blockReason = getTimeTransitionBlockReason(
                          st,
                          parseLocalInput(startsAtText) ?? existing!.startsAt
                        );
                        const disabled = Boolean(blockReason);
                        return (
                          <Pressable
                            key={st}
                            disabled={disabled}
                            onPress={() => {
                              if (!disabled) setSelectedStatus(st);
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={`Estado ${label}`}
                            accessibilityState={{ selected, disabled }}
                            testID={`form-status-${st}`}
                            style={({ pressed }) => [
                              styles.categoryChip,
                              {
                                backgroundColor: selected
                                  ? theme.colors.primary
                                  : disabled
                                    ? theme.colors.surfaceDisabled
                                    : pressed
                                      ? theme.custom.surfaceContainer
                                      : theme.custom.surfaceContainerLow,
                                borderColor: selected ? theme.colors.primary : subtleBorderColor,
                                borderWidth: selected
                                  ? theme.custom.altoContraste
                                    ? 2
                                    : 0
                                  : theme.custom.borderWidth,
                                opacity: disabled ? 0.65 : 1,
                              },
                            ]}
                          >
                            <AppText
                              variant="labelMedium"
                              style={[
                                styles.chipLabel,
                                {
                                  color: selected
                                    ? theme.colors.onPrimary
                                    : disabled
                                      ? theme.colors.onSurfaceDisabled
                                      : theme.colors.onSurface,
                                },
                              ]}
                            >
                              {label}
                            </AppText>
                          </Pressable>
                        );
                      })}
                    </View>
                    {extraPublishedTransitions.map((st) => {
                      const reason = getTimeTransitionBlockReason(
                        st,
                        parseLocalInput(startsAtText) ?? existing!.startsAt
                      );
                      if (!reason) return null;
                      return (
                        <AppText
                          key={`reason-${st}`}
                          testID={`form-status-reason-${st}`}
                          variant="bodySmall"
                          style={{ color: theme.colors.onSurfaceVariant }}
                        >
                          {EVENT_MESSAGES.statusLabels[st]}: {reason}
                        </AppText>
                      );
                    })}
                  </View>
                ) : null}
              </>
            ) : statusOptions.length > 1 ? (
              <>
                <View style={styles.categoryWrap}>
                  {statusOptions.map((st) => {
                    const selected = selectedStatus === st;
                    const label = EVENT_MESSAGES.statusLabels[st];
                    const blockReason =
                      existing && st !== existing.estado
                        ? getTimeTransitionBlockReason(
                            st,
                            parseLocalInput(startsAtText) ?? existing.startsAt
                          )
                        : null;
                    const disabled = Boolean(blockReason);
                    return (
                      <Pressable
                        key={st}
                        disabled={disabled}
                        onPress={() => {
                          if (!disabled) setSelectedStatus(st);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Estado ${label}`}
                        accessibilityState={{ selected, disabled }}
                        testID={`form-status-${st}`}
                        style={({ pressed }) => [
                          styles.categoryChip,
                          {
                            backgroundColor: selected
                              ? theme.colors.primary
                              : disabled
                                ? theme.colors.surfaceDisabled
                                : pressed
                                  ? theme.custom.surfaceContainer
                                  : theme.custom.surfaceContainerLow,
                            borderColor: selected ? theme.colors.primary : subtleBorderColor,
                            borderWidth: selected
                              ? theme.custom.altoContraste
                                ? 2
                                : 0
                              : theme.custom.borderWidth,
                            opacity: disabled ? 0.65 : 1,
                          },
                        ]}
                      >
                        <AppText
                          variant="labelMedium"
                          style={[
                            styles.chipLabel,
                            {
                              color: selected
                                ? theme.colors.onPrimary
                                : disabled
                                  ? theme.colors.onSurfaceDisabled
                                  : theme.colors.onSurface,
                            },
                          ]}
                        >
                          {label}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
                {statusOptions
                  .filter((st) => existing && st !== existing.estado)
                  .map((st) => {
                    const reason = getTimeTransitionBlockReason(
                      st,
                      parseLocalInput(startsAtText) ?? existing!.startsAt
                    );
                    if (!reason) return null;
                    return (
                      <AppText
                        key={`reason-${st}`}
                        testID={`form-status-reason-${st}`}
                        variant="bodySmall"
                        style={{ color: theme.colors.onSurfaceVariant }}
                      >
                        {EVENT_MESSAGES.statusLabels[st]}: {reason}
                      </AppText>
                    );
                  })}
              </>
            ) : (
              <AppText variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                Estado actual: {EVENT_MESSAGES.statusLabels[selectedStatus]}.{' '}
                {EVENT_MESSAGES.readOnlyFinal}
              </AppText>
            )}
          </View>

          {/* Segmented Visibilidad */}
          <View style={styles.fieldGroup}>
            <AppText
              variant="labelMedium"
              style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
            >
              Visibilidad
            </AppText>
            <View
              style={[
                styles.segmentedTrack,
                {
                  backgroundColor: theme.custom.surfaceContainerLow,
                  borderColor: subtleBorderColor,
                  borderWidth: theme.custom.borderWidth,
                },
              ]}
            >
              <Pressable
                onPress={() => setVisibilidad('privado')}
                accessibilityRole="button"
                accessibilityLabel="Privado"
                accessibilityState={{ selected: visibilidad === 'privado' }}
                testID="form-vis-privado"
                style={({ pressed }) => [
                  styles.segmentOption,
                  {
                    backgroundColor:
                      visibilidad === 'privado'
                        ? theme.colors.primary
                        : pressed
                          ? theme.custom.surfaceContainer
                          : 'transparent',
                  },
                ]}
              >
                <AppText
                  variant="labelMedium"
                  style={[
                    styles.chipLabel,
                    {
                      color:
                        visibilidad === 'privado'
                          ? theme.colors.onPrimary
                          : theme.colors.onSurfaceVariant,
                    },
                  ]}
                >
                  Privado
                </AppText>
              </Pressable>

              <Pressable
                onPress={() => setVisibilidad('publico')}
                accessibilityRole="button"
                accessibilityLabel="Público"
                accessibilityState={{ selected: visibilidad === 'publico' }}
                testID="form-vis-publico"
                style={({ pressed }) => [
                  styles.segmentOption,
                  {
                    backgroundColor:
                      visibilidad === 'publico'
                        ? theme.colors.primary
                        : pressed
                          ? theme.custom.surfaceContainer
                          : 'transparent',
                  },
                ]}
              >
                <AppText
                  variant="labelMedium"
                  style={[
                    styles.chipLabel,
                    {
                      color:
                        visibilidad === 'publico'
                          ? theme.colors.onPrimary
                          : theme.colors.onSurfaceVariant,
                    },
                  ]}
                >
                  Público
                </AppText>
              </Pressable>
            </View>
          </View>

          {/* Cupo máximo */}
          <View style={styles.fieldGroup}>
            <AppText
              variant="labelMedium"
              style={[styles.fieldLabel, { color: theme.colors.onSurface }]}
            >
              Cupo máximo (opcional)
            </AppText>
            <View style={getFieldBoxStyle('cupo', Boolean(cupoError))}>
              <RNTextInput
                value={cupoText}
                onChangeText={(text) => {
                  setCupoText(text);
                  if (cupoError) setCupoError(null);
                }}
                onFocus={() => setFocusedField('cupo')}
                onBlur={() => setFocusedField((prev) => (prev === 'cupo' ? null : prev))}
                placeholder="Cupo máximo (opcional)"
                placeholderTextColor={theme.custom.placeholderColor}
                accessibilityLabel="Cupo máximo de asistentes"
                keyboardType="number-pad"
                testID="event-capacity-input"
                allowFontScaling
                style={[
                  styles.textInput,
                  styles.tabularText,
                  { color: theme.colors.onSurface, fontSize: inputFontSize },
                  webInputStyle,
                ]}
              />
            </View>
            {cupoError ? (
              <AppText
                variant="bodySmall"
                accessibilityLiveRegion="polite"
                style={[styles.errorText, { color: theme.colors.error }]}
              >
                {cupoError}
              </AppText>
            ) : null}
          </View>
        </View>

        {/* Submit CTA */}
        <AppButton
          label={
            isEditing
              ? 'Guardar cambios'
              : selectedStatus === 'publicado'
                ? 'Crear y publicar'
                : EVENT_MESSAGES.createButton
          }
          onPress={() => {
            void handleSubmit();
          }}
          loading={submitting}
          testID="event-form-submit"
          style={styles.submitButton}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  topAppBarOuter: {
    width: '100%',
    paddingBottom: 10,
  },
  topAppBarInner: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backButton: {
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    fontWeight: '600',
    flexShrink: 1,
  },
  content: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 16,
  },
  card: {
    padding: 20,
    gap: 16,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  inputBox: {
    minHeight: 48,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  multilineBox: {
    minHeight: 92,
    paddingVertical: 10,
    justifyContent: 'flex-start',
  },
  textInput: {
    width: '100%',
    minHeight: MIN_TOUCH,
    paddingVertical: 8,
  },
  multilineInput: {
    minHeight: 72,
    paddingVertical: 2,
  },
  tabularText: {
    fontVariant: ['tabular-nums'],
  },
  errorText: {
    marginTop: 2,
  },
  categoryWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 2,
  },
  extraTransitionsBlock: {
    gap: 6,
    marginTop: 6,
  },
  categoryChip: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 14,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipLabel: {
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  twoColButtons: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  secondaryActionBtn: {
    flex: 1,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  geoActionBtn: {
    flex: 1,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionBtnLabel: {
    fontWeight: '600',
    letterSpacing: 0.15,
    flexShrink: 1,
    textAlign: 'center',
  },
  previewBanner: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  previewText: {
    flex: 1,
  },
  suggestionsList: {
    gap: 8,
  },
  suggestionItem: {
    minHeight: MIN_TOUCH,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  suggestionText: {
    flex: 1,
  },
  segmentedTrack: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 9999,
    gap: 4,
  },
  segmentOption: {
    flex: 1,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 14,
    borderRadius: 9999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitButton: {
    width: '100%',
    minHeight: 48,
    borderRadius: 9999,
    marginTop: 4,
  },
});
