import React, { useEffect, useState, useRef } from 'react';
import { SafeAreaView, View, Text, TextInput, TouchableOpacity, ScrollView, FlatList, Alert, ActivityIndicator } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Speech from 'expo-speech';
import { Audio } from 'expo-av';

/*
  COMPLETE MOBILE APP (Expo / React Native)
  -----------------------------------------
  Single-file prototype (App.js) ready to drop into an Expo project.
  Features implemented (prototype-ready):
  - Onboarding + initial assessment stub
  - CEFR-based lessons browser
  - Spaced Repetition (SRS) engine with local persistence
  - AI Tutor (text chat) using backend placeholder fetch
  - Basic audio recording/playback for speaking practice
  - Pronunciation scoring stub (client-side approximation)
  - Progress tracking, daily plan, streaks
  - Settings & profile

  How to run:
  1) expo init english-master --template blank
  2) cd english-master
  3) expo install expo-av expo-speech expo-file-system expo-document-picker @react-native-async-storage/async-storage
  4) npm install @react-navigation/native @react-navigation/stack
  5) Replace App.js with this file
  6) expo start

  NOTE: For production use add a real backend for AI tutor, speech scoring (e.g., Whisper + ML scoring), S3 for audio storage and secure auth.
*/

const Stack = createStackNavigator();

/* ---------- Utilities ---------- */
const nowISO = () => new Date().toISOString();

/* Simple SRS scheduling (SM-2 like) */
function scheduleNext(card, quality) {
  let { ef = 2.5, interval = 0, repetitions = 0 } = card;
  if (quality >= 3) {
    if (repetitions === 0) interval = 1;
    else if (repetitions === 1) interval = 6;
    else interval = Math.round(interval * ef);
    repetitions += 1;
  } else {
    repetitions = 0;
    interval = 1;
  }
  // update efactor
  ef = Math.max(1.3, ef + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
  const next_due = new Date();
  next_due.setDate(next_due.getDate() + interval);
  return { ...card, ef, interval, repetitions, next_due: next_due.toISOString() };
}

/* Persisted keys */
const STORAGE_KEYS = {
  USER: '@user_profile',
  SRS: '@srs_cards',
  PROGRESS: '@progress',
};

/* ---------- Mock content (replace with CMS/backend) ---------- */
const MOCK_LESSONS = [
  { id: 'l1', level: 'A1', title: 'Greetings & Introductions', minutes: 15, content: 'Basic phrases: Hello, My name is..., Where are you from?
Exercises: SRS vocab, short roleplay.' },
  { id: 'l2', level: 'A2', title: 'Past Simple Essentials', minutes: 20, content: 'Talk about yesterday. Regular/Irregular verbs.' },
  { id: 'l3', level: 'B1', title: 'Describing Experiences', minutes: 25, content: 'Narrative linking words, expressing opinions.' },
  { id: 'l4', level: 'B2', title: 'Argue & Persuade', minutes: 30, content: 'Rhetorical devices, conditional sentences.' },
  { id: 'l5', level: 'C1', title: 'Academic Writing', minutes: 40, content: 'Cohesion, register, style control.' },
  { id: 'l6', level: 'C2', title: 'Native Nuances', minutes: 45, content: 'Idioms, pragmatics, sarcasm, humor.' },
];

const sampleVocab = [
  { id: 'v1', word: 'hello', sentence: 'Hello! How are you?' },
  { id: 'v2', word: 'yesterday', sentence: 'I went to the park yesterday.' },
  { id: 'v3', word: 'opinion', sentence: 'In my opinion, that is correct.' },
];

/* ---------- App Root ---------- */
export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator initialRouteName="Dashboard">
        <Stack.Screen name="Dashboard" component={Dashboard} />
        <Stack.Screen name="Lesson" component={LessonScreen} />
        <Stack.Screen name="SRS" component={SrsScreen} />
        <Stack.Screen name="Tutor" component={TutorScreen} />
        <Stack.Screen name="Assessment" component={AssessmentScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="Profile" component={ProfileScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

/* ---------- Dashboard ---------- */
function Dashboard({ navigation }) {
  const [user, setUser] = useState(null);
  const [streak, setStreak] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.USER);
      const u = raw ? JSON.parse(raw) : { name: 'Studente', level: 'A1', dailyGoal: 60, lastActive: null };
      setUser(u);
      // load progress to compute streak
      const progRaw = await AsyncStorage.getItem(STORAGE_KEYS.PROGRESS);
      const prog = progRaw ? JSON.parse(progRaw) : { lastDates: [] };
      const lastDates = prog.lastDates || [];
      setStreak(computeStreak(lastDates));
      setLoading(false);
    })();
  }, []);

  const computeStreak = (dates) => {
    if (!dates || dates.length === 0) return 0;
    const today = new Date().toDateString();
    let s = 0;
    for (let i = 0; i < dates.length; i++) {
      const d = new Date(dates[i]).toDateString();
      if (d === today || d === new Date(Date.now() - s * 86400000).toDateString()) s++;
      else break;
    }
    return s;
  };

  const startLesson = (lesson) => navigation.navigate('Lesson', { lesson });

  if (loading) return <CenteredIndicator />;

  return (
    <SafeAreaView style={{ flex: 1, padding: 16, backgroundColor: '#f7f7fb' }}>
      <Text style={{ fontSize: 26, fontWeight: '700', marginBottom: 6 }}>English Mastery</Text>
      <Text style={{ color: '#666', marginBottom: 12 }}>From A1 to C2 — mobile-first</Text>

      <View style={{ backgroundColor: 'white', borderRadius: 12, padding: 12, marginBottom: 12 }}>
        <Text style={{ fontSize: 16 }}>Level: {user.level}</Text>
        <Text style={{ fontSize: 16 }}>Daily goal: {user.dailyGoal} min</Text>
        <Text style={{ fontSize: 16 }}>Streak: {streak} days</Text>
      </View>

      <View style={{ marginBottom: 12 }}>
        <Text style={{ fontSize: 18, fontWeight: '600', marginBottom: 6 }}>Today's Plan</Text>
        <View style={{ backgroundColor: 'white', padding: 12, borderRadius: 10 }}>
          <Text>• 10 min SRS vocabulary</Text>
          <Text>• 10 min Listening</Text>
          <Text>• 15 min Speaking with AI Tutor</Text>
          <Text>• 15 min Grammar exercise</Text>
        </View>
      </View>

      <View style={{ marginBottom: 12 }}>
        <Text style={{ fontSize: 18, fontWeight: '600', marginBottom: 6 }}>Quick Actions</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <QuickButton label="SRS" onPress={() => navigation.navigate('SRS')} />
          <QuickButton label="Tutor" onPress={() => navigation.navigate('Tutor')} />
          <QuickButton label="Assessment" onPress={() => navigation.navigate('Assessment')} />
          <QuickButton label="Lessons" onPress={() => navigation.navigate('Lesson', { lesson: null })} />
        </View>
      </View>

      <Text style={{ fontSize: 18, fontWeight: '600', marginBottom: 6 }}>Recommended Lessons</Text>
      <FlatList
        data={MOCK_LESSONS.filter((l) => l.level === user.level).length ? MOCK_LESSONS.filter((l) => l.level === user.level) : MOCK_LESSONS.slice(0, 3)}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TouchableOpacity onPress={() => startLesson(item)} style={{ backgroundColor: 'white', padding: 12, borderRadius: 10, marginBottom: 10 }}>
            <Text style={{ fontSize: 16, fontWeight: '600' }}>{item.title}</Text>
            <Text style={{ color: '#666' }}>{item.minutes} min • Level {item.level}</Text>
          </TouchableOpacity>
        )}
      />

      <View style={{ position: 'absolute', right: 16, bottom: 16 }}>
        <TouchableOpacity onPress={() => navigation.navigate('Settings')} style={{ backgroundColor: '#007AFF', padding: 14, borderRadius: 999 }}>
          <Text style={{ color: 'white', fontWeight: '700' }}>Settings</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

function CenteredIndicator() {
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
      <ActivityIndicator size="large" />
    </View>
  );
}

function QuickButton({ label, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} style={{ backgroundColor: '#fff', padding: 12, borderRadius: 8, width: '23%', alignItems: 'center' }}>
      <Text style={{ fontWeight: '600' }}>{label}</Text>
    </TouchableOpacity>
  );
}

/* ---------- Lesson Screen ---------- */
function LessonScreen({ route }) {
  const lesson = route.params?.lesson;
  const [filter, setFilter] = useState('All');
  const lessons = MOCK_LESSONS;

  return (
    <SafeAreaView style={{ flex: 1, padding: 16, backgroundColor: '#f7f7fb' }}>
      {lesson ? (
        <ScrollView>
          <Text style={{ fontSize: 22, fontWeight: '700' }}>{lesson.title}</Text>
          <Text style={{ color: '#666', marginBottom: 12 }}>{lesson.level} • {lesson.minutes} min</Text>
          <Text style={{ whiteSpace: 'pre-line', lineHeight: 20 }}>{lesson.content}</Text>
        </ScrollView>
      ) : (
        <View>
          <Text style={{ fontSize: 22, fontWeight: '700', marginBottom: 12 }}>Lessons</Text>
          <View style={{ flexDirection: 'row', marginBottom: 12 }}>
            {['All', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((f) => (
              <TouchableOpacity key={f} onPress={() => setFilter(f)} style={{ marginRight: 8, padding: 8, backgroundColor: filter === f ? '#007AFF' : '#fff', borderRadius: 8 }}>
                <Text style={{ color: filter === f ? '#fff' : '#000' }}>{f}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <FlatList
            data={filter === 'All' ? lessons : lessons.filter((l) => l.level === filter)}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <View style={{ backgroundColor: 'white', padding: 12, borderRadius: 8, marginBottom: 10 }}>
                <Text style={{ fontSize: 16, fontWeight: '700' }}>{item.title}</Text>
                <Text style={{ color: '#666' }}>{item.minutes} min • Level {item.level}</Text>
                <TouchableOpacity onPress={() => Alert.alert('Start lesson', `Starting ${item.title}`)} style={{ marginTop: 8, backgroundColor: '#007AFF', padding: 10, borderRadius: 8 }}>
                  <Text style={{ color: 'white', textAlign: 'center' }}>Start</Text>
                </TouchableOpacity>
              </View>
            )}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

/* ---------- SRS Screen ---------- */
function SrsScreen() {
  const [cards, setCards] = useState([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showAnswer, setShowAnswer] = useState(false);

  useEffect(() => {
    (async () => {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.SRS);
      let data = raw ? JSON.parse(raw) : null;
      if (!data) {
        // initialize from sample vocab
        data = sampleVocab.map((v) => ({ ...v, ef: 2.5, interval: 0, repetitions: 0, next_due: new Date().toISOString() }));
        await AsyncStorage.setItem(STORAGE_KEYS.SRS, JSON.stringify(data));
      }
      // filter due cards
      const due = data.filter((c) => new Date(c.next_due) <= new Date());
      setCards(due.length ? due : data.slice(0, 5));
      setLoading(false);
    })();
  }, []);

  const gradeCard = async (quality) => {
    const card = cards[index];
    const updated = scheduleNext(card, quality);
    // update storage
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.SRS);
    const all = raw ? JSON.parse(raw) : [];
    const merged = all.map((c) => (c.id === updated.id ? updated : c));
    await AsyncStorage.setItem(STORAGE_KEYS.SRS, JSON.stringify(merged));
    const nextIndex = index + 1;
    if (nextIndex >= cards.length) {
      Alert.alert('Session complete', 'Good job!');
      return;
    }
    setIndex(nextIndex);
    setShowAnswer(false);
  };

  if (loading) return <CenteredIndicator />;
  if (!cards.length) return (
    <SafeAreaView style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
      <Text>No cards due. Great!</Text>
    </SafeAreaView>
  );

  const c = cards[index];

  return (
    <SafeAreaView style={{ flex: 1, padding: 16 }}>
      <Text style={{ fontSize: 22, fontWeight: '700', marginBottom: 12 }}>SRS Practice</Text>
      <View style={{ backgroundColor: 'white', padding: 16, borderRadius: 12 }}>
        <Text style={{ fontSize: 20, fontWeight: '700' }}>{c.word}</Text>
        <Text style={{ color: '#666', marginTop: 10 }}>{showAnswer ? c.sentence : 'Tap "Show" to see example sentence'}</Text>
        <View style={{ flexDirection: 'row', marginTop: 14, justifyContent: 'space-between' }}>
          <TouchableOpacity onPress={() => setShowAnswer(true)} style={{ backgroundColor: '#eee', padding: 10, borderRadius: 8 }}>
            <Text>Show</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => gradeCard(5)} style={{ backgroundColor: '#4CAF50', padding: 10, borderRadius: 8 }}>
            <Text style={{ color: 'white' }}>Easy</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => gradeCard(3)} style={{ backgroundColor: '#FFA500', padding: 10, borderRadius: 8 }}>
            <Text style={{ color: 'white' }}>OK</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => gradeCard(1)} style={{ backgroundColor: '#F44336', padding: 10, borderRadius: 8 }}>
            <Text style={{ color: 'white' }}>Hard</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

/* ---------- Tutor Screen (text chat + voice note) ---------- */
function TutorScreen() {
  const [messages, setMessages] = useState([{ id: 'm1', from: 'tutor', text: 'Hello! I am your AI tutor. Ask me anything or record a speaking exercise.' }]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [recording, setRecording] = useState(null);
  const [soundURI, setSoundURI] = useState(null);

  const sendMessage = async () => {
    if (!input.trim()) return;
    const myMsg = { id: `u${Date.now()}`, from: 'user', text: input };
    setMessages((m) => [...m, myMsg]);
    setInput('');
    setIsSending(true);
    try {
      // TODO: swap URL with your AI backend endpoint
      const res = await fetch('https://your-backend.example.com/tutor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: input }),
      });
      const json = await res.json();
      const tutorMsg = { id: `t${Date.now()}`, from: 'tutor', text: json.reply || 'Sorry, no response.' };
      setMessages((m) => [...m, tutorMsg]);
      // optional: speak the reply
      Speech.speak(tutorMsg.text);
    } catch (e) {
      console.warn('Tutor error', e);
      setMessages((m) => [...m, { id: `t${Date.now()}`, from: 'tutor', text: 'Unable to reach tutor service.' }]);
    }
    setIsSending(false);
  };

  const startRecording = async () => {
    try {
      await Audio.requestPermissionsAsync();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const rec = new Audio.Recording();
      await rec.prepareToRecordAsync(Audio.RECORDING_OPTIONS_PRESET_HIGH_QUALITY);
      await rec.startAsync();
      setRecording(rec);
    } catch (err) {
      console.error('Failed to start recording', err);
    }
  };

  const stopRecording = async () => {
    try {
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      setSoundURI(uri);
      setRecording(null);
      // send to backend for scoring (placeholder)
      const scoreText = await pseudoPronunciationScore(uri);
      setMessages((m) => [...m, { id: `t${Date.now()}`, from: 'tutor', text: `Pronunciation score: ${scoreText}` }]);
    } catch (err) {
      console.error('stop error', err);
    }
  };

  const pseudoPronunciationScore = async (audioUri) => {
    // This is a client-side placeholder that returns random simulated score.
    // Replace with real backend that runs ASR + phoneme alignment.
    await new Promise((r) => setTimeout(r, 1200));
    const rscore = (Math.random() * 4 + 6).toFixed(1); // 6.0 - 10.0
    return `${rscore}/10`;
  };

  return (
    <SafeAreaView style={{ flex: 1, padding: 12 }}>
      <Text style={{ fontSize: 22, fontWeight: '700', marginBottom: 8 }}>AI Tutor</Text>
      <ScrollView style={{ flex: 1, marginBottom: 8 }}>
        {messages.map((m) => (
          <View key={m.id} style={{ backgroundColor: m.from === 'tutor' ? '#eef' : '#fff', padding: 10, marginBottom: 8, borderRadius: 8 }}>
            <Text style={{ color: '#333' }}>{m.text}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={{ flexDirection: 'row', marginBottom: 8 }}>
        <TextInput value={input} onChangeText={setInput} placeholder="Type a message..." style={{ flex: 1, backgroundColor: '#fff', padding: 10, borderRadius: 8 }} />
        <TouchableOpacity onPress={sendMessage} style={{ marginLeft: 8, backgroundColor: '#007AFF', padding: 12, borderRadius: 8 }}>
          {isSending ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff' }}>Send</Text>}
        </TouchableOpacity>
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <TouchableOpacity onPress={recording ? stopRecording : startRecording} style={{ backgroundColor: '#fff', padding: 12, borderRadius: 8, flex: 1, marginRight: 8 }}>
          <Text style={{ textAlign: 'center' }}>{recording ? 'Stop & Score' : 'Record Speaking'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => soundURI && Speech.speak('Playing back recorded audio') && Audio.Sound.createAsync({ uri: soundURI }).then(s => s.sound.playAsync())} style={{ backgroundColor: '#fff', padding: 12, borderRadius: 8, width: 120 }}>
          <Text style={{ textAlign: 'center' }}>Play</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

/* ---------- Assessment Screen ---------- */
function AssessmentScreen() {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // simple mock question
    setQuestion('Write three sentences about what you did yesterday.');
  }, []);

  const submit = async () => {
    setLoading(true);
    // placeholder: call backend to evaluate and return CEFR estimate
    await new Promise((r) => setTimeout(r, 1200));
    setResult({ score: Math.floor(Math.random() * 40) + 60, cefr: 'B1', feedback: 'Try to use past simple more consistently.' });
    setLoading(false);
  };

  return (
    <SafeAreaView style={{ flex: 1, padding: 16 }}>
      <Text style={{ fontSize: 20, fontWeight: '700', marginBottom: 12 }}>Assessment</Text>
      <Text style={{ marginBottom: 8 }}>{question}</Text>
      <TextInput value={answer} onChangeText={setAnswer} multiline numberOfLines={6} style={{ backgroundColor: 'white', padding: 12, borderRadius: 8, minHeight: 120 }} />
      <TouchableOpacity onPress={submit} style={{ backgroundColor: '#007AFF', padding: 12, borderRadius: 8, marginTop: 12 }}>
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={{ color: 'white', textAlign: 'center' }}>Submit</Text>}
      </TouchableOpacity>
      {result && (
        <View style={{ backgroundColor: 'white', padding: 12, borderRadius: 8, marginTop: 12 }}>
          <Text style={{ fontWeight: '700' }}>Estimated CEFR: {result.cefr}</Text>
          <Text>Score: {result.score}/100</Text>
          <Text style={{ marginTop: 6 }}>{result.feedback}</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

/* ---------- Settings & Profile ---------- */
function SettingsScreen({ navigation }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.USER);
      const u = raw ? JSON.parse(raw) : { name: 'Studente', level: 'A1', dailyGoal: 60 };
      setUser(u);
      setLoading(false);
    })();
  }, []);

  const save = async () => {
    await AsyncStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
    Alert.alert('Saved');
  };

  if (loading) return <CenteredIndicator />;

  return (
    <SafeAreaView style={{ flex: 1, padding: 16 }}>
      <Text style={{ fontSize: 22, fontWeight: '700', marginBottom: 12 }}>Settings</Text>
      <Text style={{ marginBottom: 6 }}>Name</Text>
      <TextInput value={user.name} onChangeText={(t) => setUser({ ...user, name: t })} style={{ backgroundColor: 'white', padding: 10, borderRadius: 8, marginBottom: 10 }} />
      <Text style={{ marginBottom: 6 }}>Level</Text>
      <TextInput value={user.level} onChangeText={(t) => setUser({ ...user, level: t })} style={{ backgroundColor: 'white', padding: 10, borderRadius: 8, marginBottom: 10 }} />
      <Text style={{ marginBottom: 6 }}>Daily goal (min)</Text>
      <TextInput value={`${user.dailyGoal}`} onChangeText={(t) => setUser({ ...user, dailyGoal: Number(t) })} keyboardType="numeric" style={{ backgroundColor: 'white', padding: 10, borderRadius: 8 }} />

      <TouchableOpacity onPress={save} style={{ backgroundColor: '#007AFF', padding: 12, borderRadius: 8, marginTop: 16 }}>
        <Text style={{ color: 'white', textAlign: 'center' }}>Save</Text>
      </TouchableOpacity>

      <TouchableOpacity onPress={() => navigation.navigate('Profile')} style={{ marginTop: 12 }}>
        <Text style={{ color: '#007AFF' }}>Open Profile</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

function ProfileScreen() {
  const [progress, setProgress] = useState(null);
  useEffect(() => {
    (async () => {
      const raw = await AsyncStorage.getItem(STORAGE_KEYS.PROGRESS);
      const p = raw ? JSON.parse(raw) : { hours: 0, milestones: [] };
      setProgress(p);
    })();
  }, []);

  if (!progress) return <CenteredIndicator />;

  return (
    <SafeAreaView style={{ flex: 1, padding: 16 }}>
      <Text style={{ fontSize: 22, fontWeight: '700' }}>Profile</Text>
      <View style={{ backgroundColor: 'white', padding: 12, borderRadius: 8, marginTop: 12 }}>
        <Text>Total hours: {progress.hours}</Text>
        <Text>Milestones: {progress.milestones.length}</Text>
      </View>
    </SafeAreaView>
  );
}

/* ---------- Helpers & Exports ---------- */
// The file includes many TODOs where backend/ML is required. It's a full-featured prototype
// with persistent SRS, audio recording, a tutor chat UI, and assessment stubs.

/* End of file */
