import { asset } from './lib.js';

export const EMOJI = [
  '😀', '😃', '😄', '😁', '😆', '😅',
  '😂', '😊', '😍', '🥰', '😘', '😋',
  '😜', '🤗', '🤔', '🙂', '😉', '😌',
  '😎', '🥳', '😢', '😭', '😤', '😴',
  '👍', '👎', '👌', '👏', '🙌', '🙏',
  '💪', '👋', '❤️', '🧡', '💛', '💚',
  '💙', '💜', '✨', '🔥', '🎉', '🌲',
  '🌊', '☕', '🍕', '🥂', '☀️', '🌈',
];

export const LOCATIONS = [
  {
    id: 'boathouse',
    name: 'Lake Savern Boathouse',
    address: 'North Shore Road · 1.2 mi away',
    lat: 46.0153,
    lon: -114.1232,
  },
  {
    id: 'copper-cup',
    name: 'The Copper Cup',
    address: '8 Station Street · 0.8 mi away',
    lat: 46.0212,
    lon: -114.1188,
  },
  {
    id: 'provisions',
    name: 'Pines & Provisions',
    address: '14 Market Lane · 0.4 mi away',
    lat: 46.0194,
    lon: -114.1271,
  },
];

// 32-bar waveforms measured from the bundled WAV files. Recording waveforms are
// built the same way from live microphone levels in src/main.js.
export const VOICE_WAVEFORMS = {
  weekend: [
    0.84, 0.75, 0.51, 0.88, 0.66, 0.74, 1, 0.77,
    0.77, 0.44, 0.45, 0.67, 0.86, 0.78, 0.56, 0.8,
    0.68, 0.81, 0.85, 0.93, 0.84, 0.66, 0.12, 0.47,
    0.93, 0.65, 0.79, 0.91, 0.76, 0.76, 0.47, 0.12,
  ],
  reply: [
    0.49, 0.82, 0.52, 0.53, 0.41, 0.12, 0.12, 0.12,
    0.71, 0.4, 0.52, 0.6, 1, 0.53, 0.12, 0.12,
    0.34, 0.67, 0.7, 0.6, 0.88, 0.6, 0.35, 0.66,
    0.64, 0.47, 0.57, 0.9, 0.38, 0.12, 0.12, 0.12,
  ],
};

// Geometry references measured from the two supplied iMessage screenshots.
// The first set is used by the large dark preview state; the second by the
// sent four-second voice bubble. Values are normalized bar heights for the
// 38-bar reference waveforms.
export const REFERENCE_WAVEFORMS = {
  preview: [
    0.276, 0.276, 0.241, 0.276, 0.276, 0.276, 0.276, 0.241, 0.276, 0.241,
    0.276, 0.379, 0.586, 0.862, 0.793, 0.862, 0.586, 0.655, 1, 0.655,
    0.862, 0.448, 0.793, 0.862, 0.862, 0.448, 0.276, 0.448, 0.31, 0.724,
    0.862, 0.586, 0.655, 0.448, 0.448, 0.241, 0.276, 0.724,
  ],
  sent: [
    0.13, 0.13, 0.162, 0.13, 0.162, 0.13, 0.162, 0.13, 0.585, 0.617,
    0.78, 0.52, 0.845, 0.975, 0.585, 0.78, 0.78, 0.715, 0.78, 0.91,
    0.845, 0.812, 0.812, 0.682, 0.845, 0.65, 0.78, 0.487, 0.715, 0.78,
    0.78, 0.455, 0.292, 0.13, 0.13, 0.13, 0.13, 0.162,
  ],
  // Levels are pre-shaped for the live meter's peak + 0.62 power curve so
  // the 53 visible bars land on the heights measured from the recording crop.
  recording: [
    0.12925, 0.20557, 0.12925, 0.20557, 0.2339, 0.39534, 0.43136, 0.17865,
    0.15319, 0.15319, 0.12925, 0.10689, 0.09632, 0.05009, 0.05841, 0.08618,
    0.06721, 0.10689, 0.06721, 0.06721, 0.10689, 0.08618, 0.06721, 0.10689,
    0.06721, 0.12925, 0.08618, 0.06721, 0.4132, 0.50693, 0.44982, 0.43136,
    0.58705, 0.29462, 0.62876, 0.54643, 0.71541, 0.58705, 0.62876, 0.95008,
    0.62876, 0.71541, 0.71541, 1, 0.62876, 0.26359, 0.2339, 0.15319, 0.10689,
    0.10689, 0.10689, 0.05841, 0.05841,
  ],
};

export function createReferenceSentMessages() {
  return [
    {
      id: 'reference-previous',
      type: 'sent',
      kind: 'text',
      text: 'On my way home now — see you in a few minutes!',
      referencePrevious: true,
    },
    {
      id: 'reference-sent-voice',
      type: 'sent',
      kind: 'voice',
      audioUrl: asset('media/voice-reference-4s.wav'),
      duration: 4,
      waveform: REFERENCE_WAVEFORMS.sent,
      bars: 38,
      transcript: "I hope you're having a really wonderful\nday, mama",
      transcribed: true,
      transcriptOpen: true,
      transcriptMode: 'inline',
      delivery: 'Delivered',
      keepable: true,
      speed: 1,
    },
  ];
}

export const REPLY_POOLS = {
  maya: [
    'That works for me. Want me to send the directions?',
    "Love it. I'll add it to our plans ✅",
    'Perfect — see you Friday! 🌲',
  ],
  default: [
    'Sounds good to me! 👍',
    "Love that — let's do it.",
    'Perfect, thanks for letting me know!',
    'Noted! I’ll get back to you in a bit.',
  ],
};

export function createInitialMessages() {
  return [
    { id: 'maya-title', isTitle: true, text: 'Today · 10:42 AM' },
    {
      id: 'maya-1',
      type: 'received',
      kind: 'text',
      text: 'Morning! I found a cabin by the lake for Friday. Fireplace, a little dock, and room for all four of us.',
    },
    {
      id: 'maya-2',
      type: 'sent',
      kind: 'text',
      text: 'Oh wow. That reflection 😍 Is the dock private?',
    },
    {
      id: 'maya-3',
      type: 'received',
      kind: 'voice',
      audioUrl: asset('media/voice-weekend.wav'),
      duration: 14.67,
      waveform: VOICE_WAVEFORMS.weekend,
      transcript:
        'Hey Alex, I found a cabin by the lake for Friday. It has a fireplace, a little dock, and room for all four of us. Have a listen and tell me what you think.',
      transcribed: false,
      transcriptOpen: false,
      speed: 1,
    },
    {
      id: 'maya-4',
      type: 'received',
      kind: 'text',
      text: "It's all ours until Sunday. Breakfast is included, too.",
    },
  ];
}
