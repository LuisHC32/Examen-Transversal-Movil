import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as Location from 'expo-location';
import { HelperText, TextInput, useTheme } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusOnMount } from '../a11y/useFocusOnMount';
import { AccessibleChip } from '../components/AccessibleChip';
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
  EventVisibility,
} from '../types/Event';
import type { AppStackParamList } from '../types/navigation';

type Props = NativeStackScreenProps<AppStackParamList, 'EventForm'>;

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
  // Soporta ISO completo o "AAAA-MM-DD HH:mm"
  const normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const EventFormScreen: React.FC<Props> = ({ navigation, route }) => {
  const theme = useTheme<AppTheme>();
  const { preferences } = usePreferences();
  const { getEventById, createEvent, updateEvent } = useEvents();
  const headerRef = useFocusOnMount();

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
  const [cupoText, setCupoText] = useState(existing?.cupo ? String(existing.cupo) : '');

  const [pickerTarget, setPickerTarget] = useState<'start' | 'end' | null>(null);
  const [pickerMode, setPickerMode] = useState<'date' | 'time'>('date');

  const [tituloError, setTituloError] = useState<string | null>(null);
  const [datesError, setDatesError] = useState<string | null>(null);
  const [tagsError, setTagsError] = useState<string | null>(null);
  const [cupoError, setCupoError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

    setSubmitting(true);
    try {
      if (isEditing && existing) {
        await updateEvent(existing.id, input);
      } else {
        await createEvent(input);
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

  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: theme.colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AppText
          ref={headerRef as never}
          variant="headlineSmall"
          accessibilityRole="header"
          style={[styles.header, { color: theme.colors.onBackground }]}
        >
          {isEditing ? EVENT_MESSAGES.editTitle : EVENT_MESSAGES.createTitle}
        </AppText>

        {formError ? (
          <LiveRegion
            message={formError}
            visible
            politeness="assertive"
            tone="error"
            testID="event-form-error"
          />
        ) : null}

        <TextInput
          label="Título del evento *"
          accessibilityLabel="Título del evento"
          value={titulo}
          onChangeText={(text) => {
            setTitulo(text);
            if (tituloError) setTituloError(null);
          }}
          mode="outlined"
          error={Boolean(tituloError)}
          testID="event-title-input"
          style={styles.input}
        />
        {tituloError ? (
          <HelperText type="error" visible>
            {tituloError}
          </HelperText>
        ) : null}

        <TextInput
          label="Descripción"
          accessibilityLabel="Descripción del evento"
          value={descripcion}
          onChangeText={setDescripcion}
          mode="outlined"
          multiline
          numberOfLines={3}
          testID="event-description-input"
          style={styles.input}
        />

        <AppText variant="labelLarge" style={styles.sectionLabel}>
          Categoría
        </AppText>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {EVENT_CATEGORIES.map((cat) => (
            <AccessibleChip
              key={cat}
              label={EVENT_MESSAGES.categoryLabels[cat]}
              selected={categoria === cat}
              onPress={() => setCategoria(cat)}
              testID={`form-cat-${cat}`}
            />
          ))}
        </ScrollView>

        <TextInput
          label="Etiquetas (separadas por coma)"
          accessibilityLabel="Etiquetas separadas por coma"
          value={etiquetasText}
          onChangeText={setEtiquetasText}
          mode="outlined"
          error={Boolean(tagsError)}
          testID="event-tags-input"
          style={styles.input}
        />
        {tagsError ? (
          <HelperText type="error" visible>
            {tagsError}
          </HelperText>
        ) : null}

        <TextInput
          label="Inicio (AAAA-MM-DD HH:mm) *"
          accessibilityLabel="Fecha y hora de inicio"
          value={startsAtText}
          onChangeText={(text) => {
            setStartsAtText(text);
            if (datesError) setDatesError(null);
          }}
          mode="outlined"
          error={Boolean(datesError)}
          testID="event-start-input"
          style={styles.input}
        />
        {Platform.OS !== 'web' ? (
          <View style={styles.pickerButtonsRow}>
            <AppButton
              label="Elegir fecha inicio"
              mode="outlined"
              onPress={() => openPicker('start', 'date')}
            />
            <AppButton
              label="Elegir hora inicio"
              mode="outlined"
              onPress={() => openPicker('start', 'time')}
            />
          </View>
        ) : null}

        <TextInput
          label="Término (AAAA-MM-DD HH:mm) *"
          accessibilityLabel="Fecha y hora de término"
          value={endsAtText}
          onChangeText={(text) => {
            setEndsAtText(text);
            if (datesError) setDatesError(null);
          }}
          mode="outlined"
          error={Boolean(datesError)}
          testID="event-end-input"
          style={styles.input}
        />
        {Platform.OS !== 'web' ? (
          <View style={styles.pickerButtonsRow}>
            <AppButton
              label="Elegir fecha término"
              mode="outlined"
              onPress={() => openPicker('end', 'date')}
            />
            <AppButton
              label="Elegir hora término"
              mode="outlined"
              onPress={() => openPicker('end', 'time')}
            />
          </View>
        ) : null}

        {datesError ? (
          <HelperText type="error" visible>
            {datesError}
          </HelperText>
        ) : parseLocalInput(startsAtText) ? (
          <HelperText type="info" visible>
            Vista previa inicio: {formatDateTimeCL(parseLocalInput(startsAtText)!.toISOString())}
          </HelperText>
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

        <TextInput
          label="Lugar o dirección"
          accessibilityLabel="Lugar o dirección del evento"
          value={lugar}
          onChangeText={(text) => {
            setLugar(text);
            setGeoSuggestions([]);
          }}
          mode="outlined"
          testID="event-location-input"
          style={styles.input}
        />

        <View style={styles.pickerButtonsRow}>
          <AppButton
            label="Buscar ubicación"
            icon="map-search-outline"
            mode="outlined"
            loading={searchingGeo}
            onPress={() => void handleSearchLocation()}
            testID="event-geo-search-btn"
          />
          <AppButton
            label="Usar mi ubicación"
            icon="crosshairs-gps"
            mode="outlined"
            loading={searchingGeo}
            onPress={() => void handleUseCurrentLocation()}
            testID="event-geo-gps-btn"
          />
        </View>

        {geoNotice ? (
          <HelperText type="info" visible>
            {geoNotice}
          </HelperText>
        ) : null}

        {latitude !== null && longitude !== null ? (
          <HelperText type="info" visible>
            Coordenadas seleccionadas: {latitude.toFixed(4)}, {longitude.toFixed(4)}
          </HelperText>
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
                style={[
                  styles.suggestionItem,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.outline,
                    borderWidth: theme.custom.borderWidth,
                    borderRadius: theme.roundness,
                  },
                ]}
              >
                <AppText variant="bodyMedium">{place.nombre}</AppText>
              </Pressable>
            ))}
          </View>
        ) : null}

        <AppText variant="labelLarge" style={styles.sectionLabel}>
          Visibilidad
        </AppText>
        <View style={styles.chipsRow}>
          <AccessibleChip
            label="Privado"
            selected={visibilidad === 'privado'}
            onPress={() => setVisibilidad('privado')}
            testID="form-vis-privado"
          />
          <AccessibleChip
            label="Público"
            selected={visibilidad === 'publico'}
            onPress={() => setVisibilidad('publico')}
            testID="form-vis-publico"
          />
        </View>

        <TextInput
          label="Cupo máximo (opcional)"
          accessibilityLabel="Cupo máximo de asistentes"
          value={cupoText}
          onChangeText={(text) => {
            setCupoText(text);
            if (cupoError) setCupoError(null);
          }}
          mode="outlined"
          keyboardType="number-pad"
          error={Boolean(cupoError)}
          testID="event-capacity-input"
          style={styles.input}
        />
        {cupoError ? (
          <HelperText type="error" visible>
            {cupoError}
          </HelperText>
        ) : null}

        <AppButton
          label={isEditing ? 'Guardar cambios' : EVENT_MESSAGES.createButton}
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
  flex: { flex: 1 },
  content: { padding: 16, paddingBottom: 32 },
  header: { marginBottom: 16 },
  input: { marginBottom: 8 },
  sectionLabel: { marginTop: 8, marginBottom: 6 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 4, marginBottom: 8 },
  pickerButtonsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  suggestionsList: { gap: 6, marginBottom: 10 },
  suggestionItem: { minHeight: MIN_TOUCH, padding: 10, justifyContent: 'center' },
  submitButton: { marginTop: 16 },
});
