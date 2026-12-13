import React, { useEffect, useState } from 'react';
import { filterListings, showClearButton, resultCountText } from './utils/searchUtils';
import { type SortOption, SORT_OPTIONS, sortListings } from './utils/sortUtils';
import { CATEGORIES, filterByCategory, type Category } from './utils/categoryFilter';
import {
  StyleSheet, Text, View, SafeAreaView, TextInput,
  TouchableOpacity, ScrollView,
} from 'react-native';

import { isValidRating } from './utils/validateRating';

// new vt email check
import { isVtEmail } from './utils/validateEmail';

import { isValidCode } from './utils/validateCode';

// talks to the Python verification API (backend/app.py)
import { sendCode, verifyCode } from './api/verificationApi';

// create-listing helpers
import {
  type Listing, type ListingForm, type ListingFormErrors, emptyListingForm, MAX_TITLE_LENGTH,
  validateListing, buildListing, nextListingId, sellerNameFromEmail, formatPrice,
} from './utils/listingForm';

// safe meetup spots
import { MEETUP_SPOTS, getMeetupSpot, suggestMeetupSpot, meetupMessage } from './utils/meetupSpots';

// Matches the backend's resend cooldown (verification_store.py)
const RESEND_COOLDOWN_SECONDS = 30;

// Starting mock data. Listings live in state (below) so sellers can add more.
const initialListings: Listing[] = [
  { id: 0, emoji: '📘', title: 'CS 3704 Software Engineering Textbook', course: 'CS 3704', price: 45, seller: 'Jordan Carter', desc: 'Used one semester, no highlighting, matches current edition.', category: 'Textbook' },
  { id: 1, emoji: '🛋️', title: 'Mini Fridge — dorm size', course: '', price: 60, seller: 'Maria Lopez', desc: '3.2 cu ft, barely used, pickup near West AJ.', category: 'Dorm Gear' },
  { id: 2, emoji: '📐', title: 'MATH 2114 Notes + Old Exams', course: 'MATH 2114', price: 15, seller: 'Sam Patel', desc: 'Full semester of notes plus two practice exams, PDF delivery.', category: 'Supplies' },
];

type Screen = 'login' | 'verify' | 'browse' | 'detail' | 'thread' | 'rating' | 'create';
type Message = { from: 'me' | 'them'; text: string };

export default function App() {
  const [screen, setScreen] = useState<Screen>('login');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [codeNotice, setCodeNotice] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [verifying, setVerifying] = useState(false);
  // seconds until "Send a new code" is allowed again
  const [resendIn, setResendIn] = useState(0);
  const [query, setQuery] = useState('');
  const [activeListing, setActiveListing] = useState<Listing | null>(null);
  const [messages, setMessages] = useState<Message[]>([
    { from: 'them', text: 'Hey! Yes the item is still available.' },
    { from: 'me', text: 'Great, does Friday afternoon work to meet up?' },
  ]);
  const [draft, setDraft] = useState('');
  const [rating, setRating] = useState(0);
  const [ratingError, setRatingError] = useState('');
const [ratings, setRatings] = useState<Record<string, number>>({});
  const [listings, setListings] = useState<Listing[]>(initialListings);
  const [category, setCategory] = useState<Category | null>(null);
  const [form, setForm] = useState<ListingForm>(emptyListingForm);
  const [formErrors, setFormErrors] = useState<ListingFormErrors>({});
  // null = use the suggested spot for the open listing
  const [meetupSpotId, setMeetupSpotId] = useState<string | null>(null);

  // Count down the resend timer once a second
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn(s => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  // Filter listings using the improved search function
  const filtered = filterByCategory(filterListings(listings, query), category);
  // Price sorting (PM2.4): sort only the search results, never `listings` itself
  const [sortOption, setSortOption] = useState<SortOption>('default');
  const sorted = sortListings(filtered, sortOption);

  // ----- Create listing -----
  const openCreate = () => {
    setForm(emptyListingForm);
    setFormErrors({});
    setScreen('create');
  };

  // Update one form field and clear that field's error while the user edits it
  const updateForm = (field: keyof ListingForm, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
    if (formErrors[field]) {
      setFormErrors(prev => ({ ...prev, [field]: undefined }));
    }
  };

  const submitListing = () => {
    const errors = validateListing(form);
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }
    const newListing = buildListing(form, nextListingId(listings), sellerNameFromEmail(email));
    setListings(prev => [newListing, ...prev]); // newest first
    setQuery(''); // clear any search so the new listing is visible
    setScreen('browse');
  };

  const openListing = (l: Listing) => {
    setActiveListing(l);
    setMeetupSpotId(null); // each listing starts with its own suggestion
    setScreen('detail');
  };

  // Send a message from the buyer, then a scripted reply from the seller
  const postMessage = (text: string) => {
    setMessages(prev => [...prev, { from: 'me', text }]);
    setTimeout(() => {
      setMessages(prev => [...prev, { from: 'them', text: 'Sounds good, see you then!' }]);
    }, 600);
  };

  const sendMessage = () => {
    if (!draft.trim()) return;
    postMessage(draft.trim());
    setDraft('');
  };

  // ----- Email verification -----
  // Check the email locally, then ask the backend to email a code.
  const handleSendCode = async () => {
    if (sendingCode) return;
    const trimmed = email.trim();
    if (!isVtEmail(trimmed)) {
      setEmailError('Enter a valid VT email ending in @vt.edu to get a code.');
      return;
    }
    setEmail(trimmed);
    setEmailError('');
    setSendingCode(true);
    const result = await sendCode(trimmed);
    setSendingCode(false);

    if (!result.ok && !result.retryAfter) {
      setEmailError(result.error);
      return;
    }
    // A code is on its way, or one was sent moments ago (retryAfter):
    // either way the student should go check their inbox.
    setCode('');
    setCodeError('');
    setCodeNotice('');
    setResendIn(result.ok ? RESEND_COOLDOWN_SECONDS : result.retryAfter ?? 0);
    setScreen('verify');
  };

  // Check the code's format locally, then ask the backend if it's right.
  const handleVerify = async () => {
    if (verifying) return;
    if (!isValidCode(code)) {
      setCodeError('Enter the 6-digit code we sent to your email.');
      return;
    }
    setCodeError('');
    setVerifying(true);
    const result = await verifyCode(email, code);
    setVerifying(false);

    if (!result.ok) {
      setCodeError(result.error);
      return;
    }
    setScreen('browse');
  };

  const handleResendCode = async () => {
    if (sendingCode || resendIn > 0) return;
    setCodeError('');
    setCodeNotice('');
    setSendingCode(true);
    const result = await sendCode(email);
    setSendingCode(false);

    if (!result.ok) {
      if (result.retryAfter) setResendIn(result.retryAfter);
      setCodeError(result.error);
      return;
    }
    setCode('');
    setCodeNotice(`We sent a new code to ${email}.`);
    setResendIn(RESEND_COOLDOWN_SECONDS);
  };

  const backToLogin = () => {
    setCode('');
    setCodeError('');
    setCodeNotice('');
    setScreen('login');
  };

  const handleSubmitRating = () => {
  if (!activeListing) return;
  if (!isValidRating(rating)) {
    setRatingError('Tap a star to rate your trade (1 to 5).');
    return;
  }
  setRatings(prev => ({ ...prev, [activeListing.seller]: rating }));
  setRating(0);
  setRatingError('');
  setScreen('browse');
};

  // ---------- LOGIN ----------
  if (screen === 'login') {
    return (
      <SafeAreaView style={styles.loginContainer}>
        <View style={styles.hero}>
          <Text style={styles.wordmark}>Hokie<Text style={{ color: '#F2A65A' }}>Trade</Text></Text>
          <Text style={styles.tagline}>Buy, sell, and trade with verified VT students.</Text>

          <Text style={styles.fieldLabel}>VT Email</Text>
          <TextInput
            style={[styles.field, emailError ? styles.fieldError : null]}
            placeholder="yourname@vt.edu"
            placeholderTextColor="#D9B9A6"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={(t) => { setEmail(t); if (emailError) setEmailError(''); }}
          />
          <Text style={styles.hint}>{"Must end in @vt.edu — that's how we verify you're a Hokie."}</Text>
          {emailError ? <Text style={styles.errorText}>{emailError}</Text> : null}

          <TouchableOpacity
            style={[styles.btn, sendingCode ? styles.btnDisabled : null]}
            onPress={handleSendCode}
            disabled={sendingCode}
            accessibilityRole="button"
            accessibilityState={{ disabled: sendingCode, busy: sendingCode }}
          >
            <Text style={styles.btnText}>{sendingCode ? 'Sending…' : 'Send code'}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

    // ---------- VERIFY CODE ----------
  if (screen === 'verify') {
    return (
      <SafeAreaView style={styles.loginContainer}>
        <View style={styles.hero}>
          <Text style={styles.wordmark}>Check your inbox</Text>
          <Text style={styles.tagline}>We sent a 6-digit code to {email}.</Text>
          <Text style={styles.fieldLabel}>Verification code</Text>
          <TextInput
            style={[styles.field, codeError ? styles.fieldError : null]}
            placeholder="123456"
            placeholderTextColor="#D9B9A6"
            keyboardType="number-pad"
            value={code}
            onChangeText={(t) => { setCode(t); if (codeError) setCodeError(''); }}
            maxLength={6}
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
          />
          {codeError ? <Text style={styles.errorText}>{codeError}</Text> : null}
          {codeNotice && !codeError ? <Text style={styles.hint}>{codeNotice}</Text> : null}
          <TouchableOpacity
            style={[styles.btn, verifying ? styles.btnDisabled : null]}
            onPress={handleVerify}
            disabled={verifying}
            accessibilityRole="button"
            accessibilityState={{ disabled: verifying, busy: verifying }}
          >
            <Text style={styles.btnText}>{verifying ? 'Checking…' : 'Verify'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleResendCode}
            disabled={sendingCode || resendIn > 0}
            accessibilityRole="button"
            accessibilityState={{ disabled: sendingCode || resendIn > 0 }}
          >
            <Text style={[styles.linkText, sendingCode || resendIn > 0 ? styles.linkTextDisabled : null]}>
              {sendingCode
                ? 'Sending a new code…'
                : resendIn > 0
                  ? `Send a new code in ${resendIn}s`
                  : "Didn't get it? Send a new code"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={backToLogin}>
            <Text style={styles.linkText}>← Use a different email</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }


  // ---------- BROWSE ----------
  if (screen === 'browse') {
    return (
      <SafeAreaView style={styles.browseContainer}>
        <View style={[styles.topbar, styles.topbarRow]}>
          <Text style={styles.wordmarkSmall}>Hokie<Text style={{ color: '#F2A65A' }}>Trade</Text></Text>
          <TouchableOpacity style={styles.sellBtn} onPress={openCreate}>
            <Text style={styles.sellBtnText}>+ Sell an item</Text>
          </TouchableOpacity>
        </View>
        <View style={{ padding: 20, flex: 1 }}>
          <View style={styles.searchRow}>
            <TextInput
              style={[styles.searchInput, { flex: 1 }]}
              placeholder="Search course number, e.g. CS 3704"
              value={query}
              onChangeText={setQuery}
            />
            {showClearButton(query) ? (
              <TouchableOpacity style={styles.clearBtn} onPress={() => setQuery('')}>
                <Text style={styles.clearBtnText}>Clear</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
            {[null, ...CATEGORIES].map(c => (
              <TouchableOpacity
                key={c ?? 'all'}
                style={[styles.chip, category === c && styles.chipActive]}
                onPress={() => setCategory(c)}
              >
                <Text style={[styles.chipText, category === c && styles.chipTextActive]}>
                  {c ?? 'All'}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.sortRow}
            contentContainerStyle={styles.sortRowContent}
            accessibilityRole="radiogroup"
            accessibilityLabel="Sort listings"
          >
            {SORT_OPTIONS.map(option => {
              const selected = option.value === sortOption;
              return (
                <TouchableOpacity
                  key={option.value}
                  style={[styles.sortChip, selected ? styles.sortChipSelected : null]}
                  onPress={() => setSortOption(option.value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <Text style={[styles.sortChipText, selected ? styles.sortChipTextSelected : null]}>
                    {option.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <Text style={styles.resultCount}>{resultCountText(filtered.length)}</Text>
          <ScrollView style={{ marginTop: 12 }}>
            {sorted.length === 0 ? (
              <Text style={styles.emptyText}>No listings found</Text>
            ) : sorted.map(l => (
              <TouchableOpacity key={l.id} style={styles.card} onPress={() => openListing(l)}>
                <Text style={{ fontSize: 28 }}>{l.emoji}</Text>
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <Text style={styles.cardTitle}>{l.title}</Text>
                  <Text style={styles.cardMeta}>{l.seller}</Text>
                  <Text style={styles.cardPrice}>{formatPrice(l.price)}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </SafeAreaView>
    );
  }

  // ---------- DETAIL ----------
  if (screen === 'detail' && activeListing) {
    return (
      <SafeAreaView style={styles.browseContainer}>
        <View style={styles.topbar}>
          <TouchableOpacity onPress={() => setScreen('browse')}>
            <Text style={styles.backArrow}>← Back</Text>
          </TouchableOpacity>
        </View>
        <View style={{ padding: 20 }}>
          <Text style={{ fontSize: 64, textAlign: 'center', marginBottom: 16 }}>{activeListing.emoji}</Text>
          <Text style={styles.detailTitle}>{activeListing.title}</Text>
          <Text style={styles.detailPrice}>{formatPrice(activeListing.price)}</Text>
          {activeListing.course ? <Text style={styles.detailCourse}>{activeListing.course}</Text> : null}
          <Text style={styles.detailDesc}>{activeListing.desc || 'No description provided.'}</Text>
                    <View style={styles.sellerRow}>
            <View style={styles.avatar}>
              <Text style={{ color: '#FBF6F1', fontWeight: '800' }}>
                {activeListing.seller.split(' ').map(n => n[0]).join('')}
              </Text>
            </View>
            <View style={{ marginLeft: 12 }}>
              <Text style={{ fontWeight: '700' }}>{activeListing.seller}</Text>
              <Text style={{ color: '#6A5750', fontSize: 13 }}>✓ Verified @vt.edu</Text>
              {ratings[activeListing.seller] ? (
                <Text style={{ color: '#F2A65A', fontSize: 13 }}>
                  {'★'.repeat(ratings[activeListing.seller])} your rating
                </Text>
              ) : null}
            </View>
          </View>
          <TouchableOpacity style={styles.btn} onPress={() => setScreen('thread')}>
            <Text style={styles.btnText}>Contact Seller</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ---------- MESSAGE THREAD ----------
  if (screen === 'thread' && activeListing) {
    const suggestedSpot = suggestMeetupSpot(activeListing);
    const selectedSpot = (meetupSpotId && getMeetupSpot(meetupSpotId)) || suggestedSpot;
    return (
      <SafeAreaView style={styles.browseContainer}>
        <View style={styles.topbar}>
          <TouchableOpacity onPress={() => setScreen('detail')}>
            <Text style={styles.backArrow}>← {activeListing.seller}</Text>
          </TouchableOpacity>
        </View>
        <ScrollView style={{ padding: 20, flex: 1 }}>
          {messages.map((m, i) => (
            <View
              key={i}
              style={[styles.bubble, m.from === 'me' ? styles.bubbleMe : styles.bubbleThem]}
            >
              <Text style={{ color: m.from === 'me' ? '#FBF6F1' : '#231512' }}>{m.text}</Text>
            </View>
          ))}
          <View style={styles.safeSpot}>
            <Text style={{ fontWeight: '700', fontSize: 13 }}>📍 Pick a safe meetup spot</Text>
            <Text style={styles.spotHint}>Busy, public places on campus. Meet during the day if you can.</Text>
            {MEETUP_SPOTS.map(spot => {
              const selected = spot.id === selectedSpot.id;
              return (
                <TouchableOpacity
                  key={spot.id}
                  style={[styles.spotOption, selected ? styles.spotOptionSelected : null]}
                  onPress={() => setMeetupSpotId(spot.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.spotName}>{spot.name}</Text>
                    <Text style={styles.spotDetail}>{spot.detail}</Text>
                  </View>
                  {spot.id === suggestedSpot.id ? <Text style={styles.spotBadge}>Suggested</Text> : null}
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity style={styles.spotSendBtn} onPress={() => postMessage(meetupMessage(selectedSpot))}>
              <Text style={styles.spotSendText}>Propose {selectedSpot.name}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
        <View style={styles.inputRow}>
          <TextInput
            style={styles.msgInput}
            placeholder="Type a message…"
            value={draft}
            onChangeText={setDraft}
          />
          <TouchableOpacity style={styles.sendBtn} onPress={sendMessage}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>➤</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity style={[styles.btn, { margin: 20 }]} onPress={() => setScreen('rating')}>
          <Text style={styles.btnText}>Trade complete — rate it</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  // ---------- RATING ----------
  if (screen === 'rating' && activeListing) {
    return (
      <SafeAreaView style={styles.browseContainer}>
        <View style={styles.topbar}>
          <Text style={styles.wordmarkSmall}>Rate your trade</Text>
        </View>
        <View style={{ padding: 20, alignItems: 'center' }}>
          <Text style={{ fontWeight: '700', marginTop: 20 }}>
            How was your trade with {activeListing.seller}?
          </Text>
                    <View style={{ flexDirection: 'row', marginVertical: 20 }}>
            {[1, 2, 3, 4, 5].map(n => (
              <TouchableOpacity key={n} onPress={() => { setRating(n); setRatingError(''); }}>
                <Text style={{ fontSize: 36, color: n <= rating ? '#F2A65A' : '#E6D9CE' }}>★</Text>
              </TouchableOpacity>
            ))}
          </View>
          {ratingError ? <Text style={styles.ratingErrorText}>{ratingError}</Text> : null}
          <TouchableOpacity style={styles.btn} onPress={handleSubmitRating}>
            <Text style={styles.btnText}>Submit Rating</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ---------- CREATE LISTING ----------
  if (screen === 'create') {
    return (
      <SafeAreaView style={styles.browseContainer}>
        <View style={[styles.topbar, styles.topbarRow]}>
          <TouchableOpacity onPress={() => setScreen('browse')}>
            <Text style={styles.backArrow}>← Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.wordmarkSmall}>New listing</Text>
        </View>
        <ScrollView
          contentContainerStyle={styles.formContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
        >
          <Text style={styles.formLabel}>Title *</Text>
          <TextInput
            style={[styles.formInput, formErrors.title ? styles.formInputError : null]}
            placeholder="e.g. CS 3704 Textbook"
            maxLength={MAX_TITLE_LENGTH}
            value={form.title}
            onChangeText={t => updateForm('title', t)}
          />
          {formErrors.title ? <Text style={styles.formError}>{formErrors.title}</Text> : null}

          <Text style={styles.formLabel}>Course number (optional)</Text>
          <TextInput
            style={styles.formInput}
            placeholder="e.g. CS 3704"
            autoCapitalize="characters"
            value={form.course}
            onChangeText={t => updateForm('course', t)}
          />
          <Text style={styles.formHint}>Add one for textbooks and supplies so classmates can find it.</Text>

          <Text style={styles.formLabel}>Price ($) *</Text>
          <TextInput
            style={[styles.formInput, formErrors.price ? styles.formInputError : null]}
            placeholder="e.g. 45"
            keyboardType="decimal-pad"
            value={form.price}
            onChangeText={t => updateForm('price', t)}
          />
          {formErrors.price ? <Text style={styles.formError}>{formErrors.price}</Text> : null}

          <Text style={styles.formLabel}>Description</Text>
          <TextInput
            style={[styles.formInput, styles.formInputMultiline]}
            placeholder="Condition, pickup spot, anything buyers should know"
            multiline
            value={form.desc}
            onChangeText={t => updateForm('desc', t)}
          />

          <TouchableOpacity style={styles.btn} onPress={submitListing}>
            <Text style={styles.btnText}>Post listing</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  loginContainer: { flex: 1, backgroundColor: '#7A1B3A' },
  hero: { flex: 1, justifyContent: 'center', padding: 32, gap: 6 },
  wordmark: { fontSize: 34, fontWeight: '800', color: '#FBF6F1', marginBottom: 4 },
  wordmarkSmall: { fontSize: 20, fontWeight: '800', color: '#FBF6F1' },
  tagline: { fontSize: 15, color: '#F0DCC9', marginBottom: 18 },
  fieldLabel: { fontSize: 13, color: '#F0DCC9', marginBottom: 6 },
  field: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 12,
    padding: 14,
    color: '#FBF6F1',
    fontSize: 16,
  },
  fieldError: { borderColor: '#E5751F' },
  hint: { fontSize: 12, color: '#D9B9A6', marginTop: 6 },
  errorText: { fontSize: 12, color: '#F2A65A', marginTop: 6, fontWeight: '700' },
  btn: { backgroundColor: '#E5751F', padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 18 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  btnDisabled: { opacity: 0.6 },
  linkText: { color: '#F0DCC9', fontSize: 13, textAlign: 'center', marginTop: 16 },
  linkTextDisabled: { opacity: 0.6 },
  browseContainer: { flex: 1, backgroundColor: '#FBF6F1' },
  topbar: { backgroundColor: '#7A1B3A', padding: 20 },
  backArrow: { color: '#FBF6F1', fontWeight: '700' },
  searchInput: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E6D9CE', borderRadius: 12, padding: 14, fontSize: 15 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  clearBtn: { backgroundColor: '#E6D9CE', paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12 },
  clearBtnText: { color: '#7A1B3A', fontWeight: '700', fontSize: 14 },
  resultCount: { color: '#6A5750', fontSize: 13, marginTop: 12 },
  emptyText: { color: '#6A5750', fontSize: 15, textAlign: 'center', marginTop: 32 },
  card: { flexDirection: 'row', backgroundColor: '#fff', borderWidth: 1, borderColor: '#E6D9CE', borderRadius: 16, padding: 14, marginBottom: 12, alignItems: 'center' },
  cardTitle: { fontWeight: '700', fontSize: 15 },
  cardMeta: { color: '#6A5750', fontSize: 13, marginTop: 2 },
  cardPrice: { color: '#7A1B3A', fontWeight: '800', fontSize: 15, marginTop: 4 },
  detailTitle: { fontSize: 22, fontWeight: '800', marginBottom: 4 },
  detailPrice: { fontSize: 22, fontWeight: '800', color: '#7A1B3A', marginBottom: 12 },
  detailDesc: { fontSize: 15, color: '#3A2A26', lineHeight: 22, marginBottom: 16 },
  sellerRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: '#E6D9CE', borderRadius: 14, padding: 14, marginBottom: 20 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#7A1B3A', alignItems: 'center', justifyContent: 'center' },
  bubble: { maxWidth: '78%', padding: 12, borderRadius: 16, marginBottom: 10 },
  bubbleThem: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E6D9CE', alignSelf: 'flex-start' },
  bubbleMe: { backgroundColor: '#7A1B3A', alignSelf: 'flex-end' },
  safeSpot: { backgroundColor: '#F2ECE4', borderWidth: 1, borderColor: '#E6D9CE', borderRadius: 14, padding: 14, marginTop: 10 },
  inputRow: { flexDirection: 'row', padding: 16, gap: 10, borderTopWidth: 1, borderTopColor: '#E6D9CE' },
  msgInput: { flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: '#E6D9CE', borderRadius: 24, paddingHorizontal: 16, paddingVertical: 10 },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#7A1B3A', alignItems: 'center', justifyContent: 'center' },
  // create listing
  topbarRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sellBtn: { backgroundColor: '#E5751F', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20 },
  sellBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  detailCourse: { fontSize: 13, fontWeight: '700', color: '#6A5750', marginBottom: 8 },
  formContent: { padding: 20 },
  formLabel: { fontSize: 13, fontWeight: '700', color: '#3A2A26', marginTop: 16, marginBottom: 6 },
  formInput: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E6D9CE', borderRadius: 12, padding: 14, fontSize: 15 },
  formInputError: { borderColor: '#E5751F' },
  formInputMultiline: { minHeight: 100, textAlignVertical: 'top' },
  formHint: { fontSize: 12, color: '#6A5750', marginTop: 6 },
  formError: { fontSize: 12, color: '#A8410F', marginTop: 6, fontWeight: '700' },
  ratingErrorText: { fontSize: 13, color: '#B3261E', fontWeight: '700', marginBottom: 8 },
  // meetup spot picker
  spotHint: { color: '#6A5750', fontSize: 12, marginTop: 2, marginBottom: 8 },
  spotOption: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: '#E6D9CE', borderRadius: 12, padding: 12, marginTop: 8 },
  spotOptionSelected: { borderColor: '#7A1B3A', borderWidth: 2 },
  spotName: { fontWeight: '700', fontSize: 14, color: '#231512' },
  spotDetail: { color: '#6A5750', fontSize: 12, marginTop: 2 },
  spotBadge: { backgroundColor: '#F2A65A', color: '#231512', fontSize: 11, fontWeight: '700', paddingVertical: 3, paddingHorizontal: 8, borderRadius: 10, overflow: 'hidden' },
  spotSendBtn: { backgroundColor: '#7A1B3A', padding: 12, borderRadius: 12, alignItems: 'center', marginTop: 12 },
  spotSendText: { color: '#FBF6F1', fontWeight: '700', fontSize: 14 },
  // category filter
  chipRow: { marginTop: 12, flexGrow: 0 },
  chip: { backgroundColor: '#E6D9CE', paddingVertical: 8, paddingHorizontal: 14, borderRadius: 20, marginRight: 8 },
  chipActive: { backgroundColor: '#7A1B3A' },
  chipText: { color: '#7A1B3A', fontWeight: '700', fontSize: 14 },
  chipTextActive: { color: '#fff' },
  // price sorting
  sortRow: { flexGrow: 0, marginTop: 12 },
  sortRowContent: { gap: 8 },
  sortChip: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#E6D9CE', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 14 },
  sortChipSelected: { backgroundColor: '#7A1B3A', borderColor: '#7A1B3A' },
  sortChipText: { color: '#3A2A26', fontWeight: '700', fontSize: 13 },
  sortChipTextSelected: { color: '#FBF6F1' },
});