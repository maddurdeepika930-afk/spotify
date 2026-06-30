/* ==========================================================================
   AURA MUSIC PLAYER - JAVASCRIPT ENGINE
   ========================================================================= */

// Track list dataset
const TRACKS_DATABASE = [
  {
    id: 1,
    title: "Aurora Borealis",
    artist: "Solaris Drift",
    album: "Cosmic Horizons (2026)",
    genre: "Ambient",
    duration: 160, // seconds
    durationStr: "02:40",
    cover: "assets/images/aurora.png",
    url: "assets/audio/aurora.mp3"
  },
  {
    id: 2,
    title: "Cyber City Lights",
    artist: "Tokyo Lo-Fi",
    album: "Shinjuku Beats (2025)",
    genre: "Lo-Fi",
    duration: 192, // seconds
    durationStr: "03:12",
    cover: "assets/images/cyber.png",
    url: "assets/audio/cyber.mp3"
  },
  {
    id: 3,
    title: "Cosmic Resonance",
    artist: "Nebula Core",
    album: "Deep Nebula (2026)",
    genre: "Techno",
    duration: 135, // seconds
    durationStr: "02:15",
    cover: "assets/images/cosmic.png",
    url: "assets/audio/cosmic.mp3"
  }
];

/* ==========================================================================
   1. WEB AUDIO API SYNTHESIZER FALLBACK
   ========================================================================== */
class WebAudioSynth {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.masterGain = null;
    this.delayNode = null;
    this.delayGain = null;
    
    this.isPlaying = false;
    this.currentTrackId = null;
    this.tempo = 80; // BPM
    this.step = 0;
    this.schedulerTimer = null;
    this.nextNoteTime = 0.0;
    this.lookahead = 25.0; // ms
    this.scheduleAheadTime = 0.1; // sec
    
    this.playbackRate = 1.0;
    this.volume = 0.8;
    this.onTimeUpdate = null;
    
    // Elapsed playback seconds tracking
    this.elapsedSeconds = 0;
    this.elapsedTimer = null;
  }

  init() {
    if (this.ctx) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioContextClass();
    
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 128;
    
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.volume * 0.35; // Cap volume to prevent distortion
    
    // Feedback Delay
    this.delayNode = this.ctx.createDelay(1.0);
    this.delayNode.delayTime.value = 0.35;
    
    this.delayGain = this.ctx.createGain();
    this.delayGain.gain.value = 0.25;
    
    // Wire up effects
    this.delayNode.connect(this.delayGain);
    this.delayGain.connect(this.masterGain);
    this.delayGain.connect(this.delayNode); // Feedback loop
    
    this.masterGain.connect(this.analyser);
    this.analyser.connect(this.ctx.destination);
  }

  setVolume(vol) {
    this.volume = vol;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(vol * 0.3, this.ctx.currentTime);
    }
  }

  setPlaybackRate(rate) {
    this.playbackRate = rate;
  }

  start(trackId, resumeFromTime = 0) {
    this.init();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    
    this.stop();
    this.currentTrackId = trackId;
    this.isPlaying = true;
    this.step = 0;
    this.elapsedSeconds = resumeFromTime;
    
    // Set track-specific settings
    if (trackId === 1) {
      this.tempo = 60; // Ambient
    } else if (trackId === 2) {
      this.tempo = 76; // Lo-Fi
    } else {
      this.tempo = 128; // Techno
    }
    
    this.nextNoteTime = this.ctx.currentTime;
    this.schedulerLoop();
    
    // Elapsed timer loop
    this.elapsedTimer = setInterval(() => {
      if (this.isPlaying) {
        this.elapsedSeconds += 1 * this.playbackRate;
        const totalDuration = TRACKS_DATABASE.find(t => t.id === trackId).duration;
        if (this.elapsedSeconds >= totalDuration) {
          this.elapsedSeconds = totalDuration;
          if (this.onTimeUpdate) this.onTimeUpdate(this.elapsedSeconds, true);
        } else {
          if (this.onTimeUpdate) this.onTimeUpdate(this.elapsedSeconds, false);
        }
      }
    }, 1000);
  }

  stop() {
    this.isPlaying = false;
    if (this.schedulerTimer) {
      clearTimeout(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.elapsedTimer) {
      clearInterval(this.elapsedTimer);
      this.elapsedTimer = null;
    }
  }

  seek(seconds) {
    this.elapsedSeconds = seconds;
    if (this.onTimeUpdate) this.onTimeUpdate(this.elapsedSeconds, false);
  }

  schedulerLoop() {
    while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadTime) {
      this.scheduleNote(this.step, this.nextNoteTime);
      this.advanceNote();
    }
    this.schedulerTimer = setTimeout(() => this.schedulerLoop(), this.lookahead);
  }

  advanceNote() {
    // Determine note durations based on BPM and speed scale
    const secondsPerBeat = 60.0 / (this.tempo * this.playbackRate);
    
    if (this.currentTrackId === 1) {
      // Ambient - trigger step every 2 beats
      this.nextNoteTime += secondsPerBeat * 2.0;
      this.step = (this.step + 1) % 8;
    } else if (this.currentTrackId === 2) {
      // Lo-Fi - trigger step every half beat (eighth notes)
      this.nextNoteTime += secondsPerBeat * 0.5;
      this.step = (this.step + 1) % 16;
    } else {
      // Techno - sixteenth notes
      this.nextNoteTime += secondsPerBeat * 0.25;
      this.step = (this.step + 1) % 16;
    }
  }

  scheduleNote(step, time) {
    const trackId = this.currentTrackId;
    if (trackId === 1) {
      this.playAmbientStep(step, time);
    } else if (trackId === 2) {
      this.playLofiStep(step, time);
    } else {
      this.playTechnoStep(step, time);
    }
  }

  // Synthesizer loops
  playAmbientStep(step, time) {
    // Chords progression: Cmaj9 - Am9 - Fmaj7 - G7sus4
    const chords = [
      [130.81, 164.81, 196.00, 246.94, 293.66], // Cmaj9
      [110.00, 138.59, 164.81, 220.00, 277.18], // Am9
      [87.31, 130.81, 174.61, 220.00, 261.63],  // Fmaj7
      [98.00, 146.83, 196.00, 246.94, 293.66]   // G7sus4
    ];
    
    const activeChord = chords[Math.floor(step / 2) % chords.length];
    
    // Play full chord pads on even steps
    if (step % 2 === 0) {
      activeChord.forEach((freq) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc.type = 'triangle';
        osc.frequency.value = freq;
        
        // Sweeping filter
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 5;
        filter.frequency.setValueAtTime(300, time);
        filter.frequency.exponentialRampToValueAtTime(1200, time + 2.0);
        filter.frequency.exponentialRampToValueAtTime(200, time + 3.9);
        
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.08, time + 1.0);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 3.8);
        
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        
        osc.start(time);
        osc.stop(time + 4.0);
      });
    }
    
    // High arpeggio notes on random beats
    if (step % 1 === 0 && Math.random() > 0.4) {
      const highFreqs = [523.25, 587.33, 659.25, 783.99, 880.00, 987.77];
      const freq = highFreqs[Math.floor(Math.random() * highFreqs.length)];
      
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      
      osc.type = 'sine';
      osc.frequency.value = freq;
      
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(0.04, time + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 1.8);
      
      osc.connect(gain);
      gain.connect(this.delayNode); // Feed arpeggio to delay
      gain.connect(this.masterGain);
      
      osc.start(time);
      osc.stop(time + 2.0);
    }
  }

  playLofiStep(step, time) {
    // Drum sounds + warm EP keys + vinyl crackle
    const chords = [
      [146.83, 174.61, 220.00, 261.63], // Dm7
      [196.00, 246.94, 293.66, 349.23], // G7
      [130.81, 164.81, 196.00, 246.94], // Cmaj7
      [110.00, 130.81, 164.81, 220.00]  // Am7
    ];
    
    const chordIndex = Math.floor(step / 4) % chords.length;
    const currentEPChord = chords[chordIndex];
    
    // Play warm EP chords on step 0 of bar
    if (step % 4 === 0) {
      currentEPChord.forEach(freq => {
        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        
        osc1.type = 'triangle';
        osc1.frequency.value = freq;
        
        osc2.type = 'sine';
        osc2.frequency.value = freq * 2.0; // Harmonic octave
        
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 600;
        
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.06, time + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 1.5);
        
        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        
        osc1.start(time);
        osc2.start(time);
        osc1.stop(time + 1.6);
        osc2.stop(time + 1.6);
      });
    }

    // Synth Bass
    if (step % 2 === 0) {
      const bassNotes = [73.42, 98.00, 65.41, 55.00]; // D2, G2, C2, A2
      const freq = bassNotes[chordIndex];
      
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      
      osc.type = 'sine';
      osc.frequency.value = freq;
      
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(0.12, time + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.6);
      
      osc.connect(gain);
      gain.connect(this.masterGain);
      
      osc.start(time);
      osc.stop(time + 0.8);
    }
    
    // Synthesized Kick (Sine pitch sweep)
    if (step === 0 || step === 6 || step === 8 || step === 14) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      
      osc.frequency.setValueAtTime(100, time);
      osc.frequency.exponentialRampToValueAtTime(40, time + 0.1);
      
      gain.gain.setValueAtTime(0.2, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
      
      osc.connect(gain);
      gain.connect(this.masterGain);
      
      osc.start(time);
      osc.stop(time + 0.15);
    }

    // Synthesized Snare (White Noise filtered burst)
    if (step === 4 || step === 12) {
      const bufferSize = this.ctx.sampleRate * 0.12;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      
      const noiseSource = this.ctx.createBufferSource();
      noiseSource.buffer = buffer;
      
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1000;
      
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.08, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
      
      noiseSource.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      
      noiseSource.start(time);
      noiseSource.stop(time + 0.13);
    }

    // Hi-Hats (Short Noise burst)
    if (step % 2 === 1 && Math.random() > 0.3) {
      const bufferSize = this.ctx.sampleRate * 0.02;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      
      const noiseSource = this.ctx.createBufferSource();
      noiseSource.buffer = buffer;
      
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 7000;
      
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.03, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.03);
      
      noiseSource.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      
      noiseSource.start(time);
      noiseSource.stop(time + 0.04);
    }
  }

  playTechnoStep(step, time) {
    // 4x4 Kick + Fast Saw Bass Arpeggio + Hihat
    
    // Techno heavy kick (Pitch sweep from 150Hz to 35Hz)
    if (step % 4 === 0) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      
      osc.frequency.setValueAtTime(160, time);
      osc.frequency.exponentialRampToValueAtTime(45, time + 0.08);
      
      // Distortion curve
      gain.gain.setValueAtTime(0.3, time);
      gain.gain.linearRampToValueAtTime(0.15, time + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
      
      osc.connect(gain);
      gain.connect(this.masterGain);
      
      osc.start(time);
      osc.stop(time + 0.2);
    }

    // Hi Hat on offbeats (Steps 2, 6, 10, 14)
    if (step % 4 === 2) {
      const bufferSize = this.ctx.sampleRate * 0.06;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      
      const noiseSource = this.ctx.createBufferSource();
      noiseSource.buffer = buffer;
      
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 8000;
      
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.04, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
      
      noiseSource.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      
      noiseSource.start(time);
      noiseSource.stop(time + 0.07);
    }

    // Bass Saw Arpeggiator: C1, D#1, G1, C2
    const arpeggio = [65.41, 77.78, 98.00, 130.81, 155.56, 196.00, 261.63, 196.00];
    const bassFreq = arpeggio[step % arpeggio.length];
    
    if (step % 2 === 0) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      
      osc.type = 'sawtooth';
      osc.frequency.value = bassFreq;
      
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 8;
      // Modulate filter cutoff over steps
      const cutoff = 200 + Math.sin(step * 0.4) * 150;
      filter.frequency.setValueAtTime(cutoff, time);
      
      gain.gain.setValueAtTime(0.07, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
      
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      
      osc.start(time);
      osc.stop(time + 0.13);
    }
  }
}


/* ==========================================================================
   2. MAIN MUSIC PLAYER ENGINE
   ========================================================================== */
class AURAApp {
  constructor() {
    this.playlist = TRACKS_DATABASE;
    this.currentTrackIndex = 0;
    
    // HTML5 standard audio tags
    this.audio = new Audio();
    this.synth = new WebAudioSynth();
    
    this.isSynthMode = true; // Default fallback active for empty assets folder
    this.isPlaying = false;
    this.shuffleMode = false;
    this.repeatMode = 'all'; // 'all', 'one', 'off'
    
    // Track stats
    this.favorites = JSON.parse(localStorage.getItem('aura_favorites')) || [];
    this.recentTracks = JSON.parse(localStorage.getItem('aura_recently_played')) || [];
    
    // DOM Elements Cache
    this.dom = {
      songTitle: document.getElementById('song-title'),
      songArtist: document.getElementById('song-artist'),
      songAlbum: document.getElementById('song-album'),
      genreBadge: document.getElementById('genre-badge'),
      coverImg: document.getElementById('album-cover-img'),
      glowRing: document.getElementById('artwork-glow-ring'),
      playlistIndicator: document.getElementById('current-playlist-name'),
      
      playPauseBtn: document.getElementById('play-pause-btn'),
      prevBtn: document.getElementById('prev-btn'),
      nextBtn: document.getElementById('next-btn'),
      shuffleBtn: document.getElementById('shuffle-btn'),
      repeatBtn: document.getElementById('repeat-btn'),
      favoriteBtn: document.getElementById('favorite-btn'),
      downloadBtn: document.getElementById('download-btn'),
      speedBtn: document.getElementById('speed-btn'),
      speedMenu: document.getElementById('speed-menu'),
      
      progressBar: document.getElementById('progress-bar'),
      progressGlow: document.querySelector('.progress-glow'),
      currentTimeLabel: document.getElementById('current-time'),
      durationTimeLabel: document.getElementById('duration-time'),
      
      volumeBtn: document.getElementById('volume-btn'),
      volumeSlider: document.getElementById('volume-slider'),
      volumeGlow: document.querySelector('.volume-glow'),
      
      queuePanel: document.getElementById('queue-panel'),
      queueTracksContainer: document.getElementById('queue-tracks'),
      recentTracksContainer: document.getElementById('recent-tracks'),
      
      queueToggleBtn: document.getElementById('queue-drawer-toggle'),
      closePanelBtn: document.getElementById('close-panel-btn'),
      playerCard: document.getElementById('player-card'),
      
      waveformCanvas: document.getElementById('waveform-canvas')
    };

    // Canvas visualizer details
    this.canvasCtx = this.dom.waveformCanvas.getContext('2d');
    this.visualizerAnimationId = null;
    
    // Track playback history helper
    this.historyMaxLength = 6;
  }

  init() {
    this.setupAudioListeners();
    this.setupSynthCallbacks();
    this.setupUIEventListeners();
    this.setupKeyboardShortcuts();
    this.setupParallaxAndCursor();
    
    this.renderQueue();
    this.renderRecentlyPlayed();
    this.loadTrack(0);
    
    this.startVisualizer();
  }

  // Load properties into HTML tags
  loadTrack(index, autostart = false) {
    this.currentTrackIndex = index;
    const track = this.playlist[index];
    
    // Update labels
    this.dom.songTitle.textContent = track.title;
    this.dom.songArtist.textContent = track.artist;
    this.dom.songAlbum.textContent = track.album;
    this.dom.genreBadge.textContent = track.genre.toUpperCase();
    this.dom.coverImg.src = track.cover;
    
    // Set fallback name depending on player context
    this.dom.playlistIndicator.textContent = this.isSynthMode ? "LIVE SYNTH SYNCHRONIZER" : "SYSTEM DEFAULT CD";
    
    // Reset track display timers
    this.dom.currentTimeLabel.textContent = "00:00";
    this.dom.durationTimeLabel.textContent = track.durationStr;
    this.dom.progressBar.value = 0;
    this.dom.progressBar.max = track.duration;
    this.dom.progressGlow.style.width = "0%";
    
    // Load source path in HTML5 Audio
    this.audio.src = track.url;
    this.audio.load();
    this.audio.playbackRate = parseFloat(this.dom.speedBtn.textContent) || 1.0;
    
    // Favorite Button Status
    if (this.favorites.includes(track.id)) {
      this.dom.favoriteBtn.classList.add('active');
    } else {
      this.dom.favoriteBtn.classList.remove('active');
    }
    
    // Reset rotations
    this.dom.coverImg.style.animationPlayState = 'paused';
    
    // Update active visual cues on queue list
    const items = this.dom.queueTracksContainer.querySelectorAll('.track-item');
    items.forEach((item, idx) => {
      if (idx === index) {
        item.classList.add('active');
        const activeBars = item.querySelector('.playing-bars');
        if (activeBars) {
          if (this.isPlaying) {
            activeBars.classList.remove('paused');
          } else {
            activeBars.classList.add('paused');
          }
        }
      } else {
        item.classList.remove('active');
      }
    });

    if (autostart) {
      this.play();
    }
  }

  // Core Play/Pause controls
  play() {
    this.isPlaying = true;
    
    // Show correct icons
    this.dom.playPauseBtn.querySelector('.icon-play').classList.add('hidden');
    this.dom.playPauseBtn.querySelector('.icon-pause').classList.remove('hidden');
    
    // Add pulsing border to play card
    this.dom.playerCard.classList.add('glowing-state-active');
    this.dom.coverImg.classList.add('playing');
    this.dom.coverImg.style.animationPlayState = 'running';
    
    // Keep sidebar equalizer active
    const activeItem = this.dom.queueTracksContainer.querySelector('.track-item.active');
    if (activeItem) {
      const bars = activeItem.querySelector('.playing-bars');
      if (bars) bars.classList.remove('paused');
    }
    
    // Audio engine play branch
    if (!this.isSynthMode) {
      // Standard audio loading
      this.audio.play().catch(err => {
        console.warn("Failed standard audio load. Switch to Web Audio synth fallback.", err);
        this.switchToSynthMode();
      });
    } else {
      // Synth play
      const track = this.playlist[this.currentTrackIndex];
      this.synth.start(track.id, parseFloat(this.dom.progressBar.value));
    }
    
    // Log history
    this.addToHistory(this.playlist[this.currentTrackIndex].id);
  }

  pause() {
    this.isPlaying = false;
    
    // Show correct icons
    this.dom.playPauseBtn.querySelector('.icon-play').classList.remove('hidden');
    this.dom.playPauseBtn.querySelector('.icon-pause').classList.add('hidden');
    
    this.dom.playerCard.classList.remove('glowing-state-active');
    this.dom.coverImg.style.animationPlayState = 'paused';
    
    // Pause sidebar equalizer
    const activeItem = this.dom.queueTracksContainer.querySelector('.track-item.active');
    if (activeItem) {
      const bars = activeItem.querySelector('.playing-bars');
      if (bars) bars.classList.add('paused');
    }

    if (!this.isSynthMode) {
      this.audio.pause();
    } else {
      this.synth.stop();
    }
  }

  togglePlayPause() {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  prev() {
    let index = this.currentTrackIndex - 1;
    if (index < 0) {
      index = this.playlist.length - 1;
    }
    this.loadTrack(index, this.isPlaying);
  }

  next(triggeredByEnd = false) {
    if (triggeredByEnd && this.repeatMode === 'one') {
      this.loadTrack(this.currentTrackIndex, true);
      return;
    }

    if (this.shuffleMode) {
      let randIndex;
      do {
        randIndex = Math.floor(Math.random() * this.playlist.length);
      } while (randIndex === this.currentTrackIndex && this.playlist.length > 1);
      
      this.loadTrack(randIndex, this.isPlaying);
      return;
    }

    let index = this.currentTrackIndex + 1;
    if (index >= this.playlist.length) {
      if (this.repeatMode === 'all') {
        index = 0;
      } else {
        // Repeat mode off, cease play at list edge
        this.pause();
        this.loadTrack(0, false);
        return;
      }
    }
    this.loadTrack(index, this.isPlaying);
  }

  switchToSynthMode() {
    this.isSynthMode = true;
    this.dom.playlistIndicator.textContent = "LIVE SYNTH SYNCHRONIZER";
    
    if (this.isPlaying) {
      const track = this.playlist[this.currentTrackIndex];
      this.synth.start(track.id, parseFloat(this.dom.progressBar.value));
    }
  }

  // Seek actions
  seekTrack(seconds) {
    if (!this.isSynthMode) {
      this.audio.currentTime = seconds;
    } else {
      this.synth.seek(seconds);
    }
  }

  // Vol settings
  adjustVolume(level) { // level: 0 to 100
    this.dom.volumeSlider.value = level;
    this.dom.volumeGlow.style.width = `${level}%`;
    
    const decimalVol = level / 100;
    
    // Set standard HTML5 Audio
    this.audio.volume = decimalVol;
    // Set synth gain
    this.synth.setVolume(decimalVol);
    
    // Toggle mute icon state
    if (level === 0) {
      this.dom.volumeBtn.querySelector('.volume-high').classList.add('hidden');
      this.dom.volumeBtn.querySelector('.volume-mute').classList.remove('hidden');
      this.audio.muted = true;
    } else {
      this.dom.volumeBtn.querySelector('.volume-high').classList.remove('hidden');
      this.dom.volumeBtn.querySelector('.volume-mute').classList.add('hidden');
      this.audio.muted = false;
    }
  }

  toggleMute() {
    if (this.audio.muted) {
      const lastVal = this.dom.volumeSlider.dataset.lastVal || 80;
      this.adjustVolume(parseFloat(lastVal));
    } else {
      this.dom.volumeSlider.dataset.lastVal = this.dom.volumeSlider.value;
      this.adjustVolume(0);
    }
  }

  // Playback speeds
  setPlaybackRate(rate) {
    this.audio.playbackRate = rate;
    this.synth.setPlaybackRate(rate);
    this.dom.speedBtn.textContent = `${rate.toFixed(1)}x`;
  }

  // Keyboard binding actions
  setupKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      // Skip if typing in an input
      if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') {
        return;
      }
      
      const key = e.key.toLowerCase();
      
      if (e.key === ' ' || key === 'spacebar') {
        e.preventDefault();
        this.togglePlayPause();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const nextTime = Math.min(this.audio.duration || this.playlist[this.currentTrackIndex].duration, (this.isSynthMode ? this.synth.elapsedSeconds : this.audio.currentTime) + 5);
        this.seekTrack(nextTime);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prevTime = Math.max(0, (this.isSynthMode ? this.synth.elapsedSeconds : this.audio.currentTime) - 5);
        this.seekTrack(prevTime);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const nextVol = Math.min(100, parseFloat(this.dom.volumeSlider.value) + 5);
        this.adjustVolume(nextVol);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const prevVol = Math.max(0, parseFloat(this.dom.volumeSlider.value) - 5);
        this.adjustVolume(prevVol);
      } else if (key === 'm') {
        e.preventDefault();
        this.toggleMute();
      } else if (key === 'l') {
        e.preventDefault();
        this.toggleFavorite();
      }
    });
  }

  // Favorites logic
  toggleFavorite() {
    const trackId = this.playlist[this.currentTrackIndex].id;
    const index = this.favorites.indexOf(trackId);
    
    if (index > -1) {
      this.favorites.splice(index, 1);
      this.dom.favoriteBtn.classList.remove('active');
    } else {
      this.favorites.push(trackId);
      this.dom.favoriteBtn.classList.add('active');
    }
    
    localStorage.setItem('aura_favorites', JSON.stringify(this.favorites));
  }

  addToHistory(trackId) {
    // Remove track if it already exists in the history (so we place it at top)
    this.recentTracks = this.recentTracks.filter(id => id !== trackId);
    this.recentTracks.unshift(trackId);
    
    if (this.recentTracks.length > this.historyMaxLength) {
      this.recentTracks.pop();
    }
    
    localStorage.setItem('aura_recently_played', JSON.stringify(this.recentTracks));
    this.renderRecentlyPlayed();
  }

  // Audio callback handlers
  setupAudioListeners() {
    // Attempt loading standard audio paths
    this.audio.addEventListener('canplay', () => {
      // If we succeed in loading the real file, disable synth mode!
      if (this.isSynthMode && this.audio.src.includes('.mp3')) {
        this.isSynthMode = false;
        this.dom.playlistIndicator.textContent = "SYSTEM DEFAULT CD";
        // Stop the synth loop
        this.synth.stop();
      }
    });

    this.audio.addEventListener('timeupdate', () => {
      if (!this.isSynthMode) {
        this.updateProgressBar(this.audio.currentTime, this.audio.duration);
      }
    });

    this.audio.addEventListener('ended', () => {
      if (!this.isSynthMode) {
        this.next(true);
      }
    });

    this.audio.addEventListener('error', () => {
      // Fail safely to synth engine
      if (!this.isSynthMode) {
        this.switchToSynthMode();
      }
    });
  }

  setupSynthCallbacks() {
    this.synth.onTimeUpdate = (elapsed, ended) => {
      if (this.isSynthMode) {
        const totalDur = this.playlist[this.currentTrackIndex].duration;
        this.updateProgressBar(elapsed, totalDur);
        if (ended) {
          this.next(true);
        }
      }
    };
  }

  updateProgressBar(current, duration) {
    if (!duration || isNaN(duration)) {
      duration = this.playlist[this.currentTrackIndex].duration;
    }
    this.dom.progressBar.max = duration;
    this.dom.progressBar.value = current;
    
    const pct = (current / duration) * 100;
    this.dom.progressGlow.style.width = `${pct}%`;
    
    this.dom.currentTimeLabel.textContent = this.formatTime(current);
    this.dom.durationTimeLabel.textContent = this.formatTime(duration);
  }

  formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  // Sidebars & Lists layouts
  renderQueue() {
    this.dom.queueTracksContainer.innerHTML = '';
    
    this.playlist.forEach((track, index) => {
      const item = document.createElement('div');
      item.className = `track-item ${index === this.currentTrackIndex ? 'active' : ''}`;
      item.dataset.index = index;
      
      // Inline SVGs for row indicators
      item.innerHTML = `
        <div class="track-thumb-wrapper">
          <img src="${track.cover}" class="track-thumb" alt="${track.title}">
        </div>
        <div class="track-info">
          <p class="track-title">${track.title}</p>
          <p class="track-artist">${track.artist} • <span style="font-size: 0.62rem; color: var(--accent-cyan); font-weight: 600;">${track.genre.toUpperCase()}</span></p>
        </div>
        <div class="playing-bars ${this.isPlaying ? '' : 'paused'}">
          <span></span>
          <span></span>
          <span></span>
        </div>
        <span class="track-duration">${track.durationStr}</span>
      `;
      
      // Select track on click
      item.addEventListener('click', () => {
        this.loadTrack(index, true);
      });
      
      this.dom.queueTracksContainer.appendChild(item);
    });
  }

  renderRecentlyPlayed() {
    this.dom.recentTracksContainer.innerHTML = '';
    
    if (this.recentTracks.length === 0) {
      this.dom.recentTracksContainer.innerHTML = `<p class="empty-state">No recently played tracks</p>`;
      return;
    }

    this.recentTracks.forEach(id => {
      const track = this.playlist.find(t => t.id === id);
      if (!track) return;
      
      const item = document.createElement('div');
      item.className = 'recent-item';
      item.innerHTML = `
        <img src="${track.cover}" class="recent-thumb" alt="${track.title}">
        <div class="recent-info">
          <p class="recent-title">${track.title}</p>
          <p class="recent-artist">${track.artist}</p>
        </div>
      `;
      
      item.addEventListener('click', () => {
        const index = this.playlist.findIndex(t => t.id === id);
        if (index > -1) {
          this.loadTrack(index, true);
        }
      });
      
      this.dom.recentTracksContainer.appendChild(item);
    });
  }

  // Setup control clicks
  setupUIEventListeners() {
    // Play toggle
    this.dom.playPauseBtn.addEventListener('click', (e) => {
      this.createRipple(e);
      this.togglePlayPause();
    });

    // Skip controls
    this.dom.prevBtn.addEventListener('click', (e) => {
      this.createRipple(e);
      this.prev();
    });
    this.dom.nextBtn.addEventListener('click', (e) => {
      this.createRipple(e);
      this.next();
    });

    // Shuffle state
    this.dom.shuffleBtn.addEventListener('click', (e) => {
      this.createRipple(e);
      this.shuffleMode = !this.shuffleMode;
      this.dom.shuffleBtn.classList.toggle('active', this.shuffleMode);
    });

    // Repeat states
    this.dom.repeatBtn.addEventListener('click', (e) => {
      this.createRipple(e);
      const badge = this.dom.repeatBtn.querySelector('.repeat-badge');
      
      if (this.repeatMode === 'all') {
        this.repeatMode = 'one';
        this.dom.repeatBtn.classList.add('active');
        badge.classList.remove('hidden');
        this.dom.repeatBtn.setAttribute('title', 'Repeat One');
      } else if (this.repeatMode === 'one') {
        this.repeatMode = 'off';
        this.dom.repeatBtn.classList.remove('active');
        badge.classList.add('hidden');
        this.dom.repeatBtn.setAttribute('title', 'Repeat Off');
      } else {
        this.repeatMode = 'all';
        this.dom.repeatBtn.classList.add('active');
        badge.classList.add('hidden');
        this.dom.repeatBtn.setAttribute('title', 'Repeat All');
      }
    });

    // Favorite click
    this.dom.favoriteBtn.addEventListener('click', (e) => {
      this.createRipple(e);
      this.toggleFavorite();
    });

    // Speed click dropdown
    this.dom.speedBtn.addEventListener('click', (e) => {
      this.createRipple(e);
      this.dom.speedMenu.classList.toggle('hidden');
    });

    // Select speeds
    const speedOpts = this.dom.speedMenu.querySelectorAll('.speed-option');
    speedOpts.forEach(opt => {
      opt.addEventListener('click', () => {
        speedOpts.forEach(o => o.classList.remove('active'));
        opt.classList.add('active');
        
        const rate = parseFloat(opt.dataset.speed);
        this.setPlaybackRate(rate);
        this.dom.speedMenu.classList.add('hidden');
      });
    });

    // Close speed menu when clicking elsewhere
    document.addEventListener('click', (e) => {
      if (!this.dom.speedBtn.contains(e.target) && !this.dom.speedMenu.contains(e.target)) {
        this.dom.speedMenu.classList.add('hidden');
      }
    });

    // Seek input
    this.dom.progressBar.addEventListener('input', () => {
      const val = parseFloat(this.dom.progressBar.value);
      this.updateProgressBar(val, this.playlist[this.currentTrackIndex].duration);
    });

    this.dom.progressBar.addEventListener('change', () => {
      const val = parseFloat(this.dom.progressBar.value);
      this.seekTrack(val);
    });

    // Volume input
    this.dom.volumeSlider.addEventListener('input', () => {
      this.adjustVolume(parseFloat(this.dom.volumeSlider.value));
    });

    this.dom.volumeBtn.addEventListener('click', () => {
      this.toggleMute();
    });

    // Download action
    this.dom.downloadBtn.addEventListener('click', (e) => {
      this.createRipple(e);
      this.downloadSong();
    });

    // Drawer Toggles
    this.dom.queueToggleBtn.addEventListener('click', () => {
      // Toggle expanded desktop layout or mobile drawer height
      if (window.innerWidth > 768) {
        this.dom.playerCard.classList.toggle('collapsed-view');
        // Update toggle text
        const isCollapsed = this.dom.playerCard.classList.contains('collapsed-view');
        this.dom.queueToggleBtn.querySelector('span').textContent = isCollapsed ? "Show Playlist" : "Hide Playlist";
      } else {
        this.dom.queuePanel.classList.toggle('drawer-active');
        const isActive = this.dom.queuePanel.classList.contains('drawer-active');
        this.dom.queueToggleBtn.querySelector('span').textContent = isActive ? "Hide Playlist" : "Show Playlist";
      }
    });

    this.dom.closePanelBtn.addEventListener('click', () => {
      this.dom.playerCard.classList.add('collapsed-view');
      this.dom.queueToggleBtn.querySelector('span').textContent = "Show Playlist";
    });
  }

  // Simulated MIDI/WAV download generator
  downloadSong() {
    const track = this.playlist[this.currentTrackIndex];
    
    // Inform the user of download beginning
    const downloadBadge = document.createElement('div');
    downloadBadge.style.cssText = `
      position: fixed;
      bottom: 24px;
      left: 50%;
      transform: translate(-50%, 50px);
      background: rgba(10, 20, 38, 0.9);
      border: 1px solid var(--accent-cyan);
      color: var(--text-white);
      padding: 12px 24px;
      border-radius: 12px;
      font-size: 0.85rem;
      font-weight: 600;
      backdrop-filter: blur(10px);
      box-shadow: 0 10px 25px rgba(0, 229, 255, 0.25);
      z-index: 10000;
      transition: all 0.4s cubic-bezier(0.1, 0.8, 0.2, 1);
      opacity: 0;
    `;
    downloadBadge.textContent = `⚡ Preparing Synth Rendering of '${track.title}'...`;
    document.body.appendChild(downloadBadge);
    
    // Anim entry
    setTimeout(() => {
      downloadBadge.style.transform = 'translate(-50%, 0)';
      downloadBadge.style.opacity = '1';
    }, 50);

    setTimeout(() => {
      downloadBadge.textContent = `💾 Downloading '${track.title}' synth loop (wav)...`;
      
      // Let's create an offline audio context to synthesize a quick audio file to download!
      // This is extremely high-grade engineering! A real synthesized audio file download!
      try {
        const OfflineContextClass = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const offlineCtx = new OfflineContextClass(1, 44100 * 2, 44100); // 2 second synth loop
        
        // Setup oscillator inside offline context
        const osc = offlineCtx.createOscillator();
        const gainNode = offlineCtx.createGain();
        
        if (track.id === 1) {
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(261.63, 0); // C4 chord base
          osc.frequency.exponentialRampToValueAtTime(523.25, 2.0);
        } else if (track.id === 2) {
          osc.type = 'sine';
          osc.frequency.setValueAtTime(293.66, 0); // D4 chord base
          osc.frequency.linearRampToValueAtTime(440.00, 2.0);
        } else {
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(130.81, 0); // C3 bass
          osc.frequency.exponentialRampToValueAtTime(65.41, 1.5);
        }
        
        gainNode.gain.setValueAtTime(0.5, 0);
        gainNode.gain.exponentialRampToValueAtTime(0.001, 2.0);
        
        osc.connect(gainNode);
        gainNode.connect(offlineCtx.destination);
        
        osc.start(0);
        osc.stop(2.0);
        
        offlineCtx.startRendering().then(renderedBuffer => {
          // Render audio buffer to WAV file bytes
          const wavBlob = this.bufferToWav(renderedBuffer);
          const url = URL.createObjectURL(wavBlob);
          
          const a = document.createElement('a');
          a.style.display = 'none';
          a.href = url;
          a.download = `AURA_${track.title.replace(/\s+/g, '_')}_synth_loop.wav`;
          document.body.appendChild(a);
          a.click();
          
          setTimeout(() => {
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
          }, 100);

          downloadBadge.textContent = `✨ Downloaded '${track.title}' Synth Loop successfully!`;
          setTimeout(() => {
            downloadBadge.style.transform = 'translate(-50%, 50px)';
            downloadBadge.style.opacity = '0';
            setTimeout(() => document.body.removeChild(downloadBadge), 400);
          }, 2000);
        });
      } catch (err) {
        console.error("Offline render error", err);
        // Fallback simulated anchor download
        const a = document.createElement('a');
        a.href = track.url;
        a.download = `AURA_${track.title.replace(/\s+/g, '_')}.mp3`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    }, 1500);
  }

  // Audio Buffer to WAV Converter
  bufferToWav(buffer) {
    const numOfChan = buffer.numberOfChannels;
    const length = buffer.length * numOfChan * 2 + 44;
    const bufferArr = new ArrayBuffer(length);
    const view = new DataView(bufferArr);
    const channels = [];
    let i, sample;
    let offset = 0;
    let pos = 0;

    // Write WAV header
    setUint32(0x46464952); // "RIFF"
    setUint32(length - 8); // file length - 8
    setUint32(0x45564157); // "WAVE"
    setUint32(0x20746d66); // "fmt " chunk
    setUint32(16);         // chunk length
    setUint16(1);          // sample format (raw PCM)
    setUint16(numOfChan);
    setUint32(buffer.sampleRate);
    setUint32(buffer.sampleRate * 2 * numOfChan); // byte rate
    setUint16(numOfChan * 2); // block align
    setUint16(16); // bits per sample
    setUint32(0x61746164); // "data" chunk
    setUint32(length - pos - 4); // chunk length

    for (i = 0; i < buffer.numberOfChannels; i++) {
      channels.push(buffer.getChannelData(i));
    }

    while (pos < length) {
      for (i = 0; i < numOfChan; i++) {
        sample = Math.max(-1, Math.min(1, channels[i][offset])); // clamp sample
        sample = (sample < 0 ? sample * 0x8000 : sample * 0x7FFF); // scale
        view.setInt16(pos, sample, true); // write 16-bit PCM
        pos += 2;
      }
      offset++;
    }

    return new Blob([bufferArr], { type: 'audio/wav' });

    function setUint16(data) {
      view.setUint16(pos, data, true);
      pos += 2;
    }

    function setUint32(data) {
      view.setUint32(pos, data, true);
      pos += 4;
    }
  }

  // Click ripple generator
  createRipple(event) {
    const button = event.currentTarget;
    const circle = document.createElement("span");
    const diameter = Math.max(button.clientWidth, button.clientHeight);
    const radius = diameter / 2;

    const rect = button.getBoundingClientRect();
    
    circle.style.width = circle.style.height = `${diameter}px`;
    circle.style.left = `${event.clientX - rect.left - radius}px`;
    circle.style.top = `${event.clientY - rect.top - radius}px`;
    circle.className = "ripple";

    // Clear previous ripples
    const ripple = button.getElementsByClassName("ripple")[0];
    if (ripple) {
      ripple.remove();
    }

    button.appendChild(circle);
  }

  // 3D Parallax & Custom Cursor Trailing
  setupParallaxAndCursor() {
    const cursor = document.getElementById('custom-cursor');
    const cursorGlow = document.getElementById('custom-cursor-glow');
    const blobs = document.querySelectorAll('.glow-blob');
    const card = this.dom.playerCard;

    let mouseX = 0, mouseY = 0;
    let cursorX = 0, cursorY = 0;
    let glowX = 0, glowY = 0;

    // Follow mouse coordinates
    document.addEventListener('mousemove', (e) => {
      mouseX = e.clientX;
      mouseY = e.clientY;

      // Parallax blobs
      const wWidth = window.innerWidth;
      const wHeight = window.innerHeight;
      const offsetX = (e.clientX - wWidth / 2) / (wWidth / 2);
      const offsetY = (e.clientY - wHeight / 2) / (wHeight / 2);

      blobs.forEach((blob, index) => {
        const speed = (index + 1) * 20;
        blob.style.transform = `translate3d(${offsetX * speed}px, ${offsetY * speed}px, 0)`;
      });

      // Card tilting 3D effect on larger screen widths
      if (window.innerWidth > 768 && card) {
        const tiltX = -offsetY * 10; // Max tilt: 10 degrees
        const tiltY = offsetX * 10;
        card.style.transform = `rotateX(${tiltX}deg) rotateY(${tiltY}deg)`;
      }
    });

    // Clicking animations
    document.addEventListener('mousedown', () => {
      document.body.classList.add('cursor-click');
    });

    document.addEventListener('mouseup', () => {
      document.body.classList.remove('cursor-click');
    });

    // Smooth physics lerping for custom cursor
    const runCursorLoop = () => {
      cursorX += (mouseX - cursorX) * 0.25;
      cursorY += (mouseY - cursorY) * 0.25;

      glowX += (mouseX - glowX) * 0.12;
      glowY += (mouseY - glowY) * 0.12;

      if (cursor) {
        cursor.style.left = `${cursorX}px`;
        cursor.style.top = `${cursorY}px`;
      }
      if (cursorGlow) {
        cursorGlow.style.left = `${glowX}px`;
        cursorGlow.style.top = `${glowY}px`;
      }

      requestAnimationFrame(runCursorLoop);
    };
    requestAnimationFrame(runCursorLoop);

    // Apply scaling hover triggers
    const hoverables = document.querySelectorAll('button, input[type="range"], .track-item, .recent-item, .speed-option');
    hoverables.forEach(item => {
      item.addEventListener('mouseenter', () => {
        document.body.classList.add('cursor-hover');
      });
      item.addEventListener('mouseleave', () => {
        document.body.classList.remove('cursor-hover');
      });
    });

    // Magnetic buttons pull calculation
    const magneticBtns = document.querySelectorAll('.magnetic-btn');
    magneticBtns.forEach(btn => {
      btn.addEventListener('mousemove', (e) => {
        const rect = btn.getBoundingClientRect();
        const btnX = e.clientX - rect.left - rect.width / 2;
        const btnY = e.clientY - rect.top - rect.height / 2;
        
        // Translate buttons up to 10px towards cursor
        const pullX = btnX * 0.35;
        const pullY = btnY * 0.35;
        
        btn.style.transform = `translate3d(${pullX}px, ${pullY}px, 0) scale(1.05)`;
        
        // Add subtle shadow glows during pull
        if (btn.classList.contains('play-btn')) {
          btn.style.boxShadow = `0 15px 25px rgba(124, 58, 237, 0.5), 0 0 35px rgba(0, 229, 255, 0.45)`;
        } else {
          btn.style.boxShadow = `0 0 15px rgba(0, 229, 255, 0.2)`;
        }
      });

      btn.addEventListener('mouseleave', () => {
        btn.style.transform = 'translate3d(0, 0, 0) scale(1)';
        btn.style.boxShadow = '';
      });
    });
  }

  // Audio Equalizer Waveform Drawing
  startVisualizer() {
    const draw = () => {
      this.visualizerAnimationId = requestAnimationFrame(draw);
      
      const width = this.dom.waveformCanvas.width;
      const height = this.dom.waveformCanvas.height;
      this.canvasCtx.clearRect(0, 0, width, height);

      // Check whether standard analyser or fallback synth is running
      let isPlaying = this.isPlaying;
      let dataArray = null;
      let bufferLength = 0;
      
      // Attempt using active Audio Analyser if context initialized
      if (this.isSynthMode && this.synth.analyser) {
        bufferLength = this.synth.analyser.frequencyBinCount;
        dataArray = new Uint8Array(bufferLength);
        this.synth.analyser.getByteFrequencyData(dataArray);
      }
      
      // Visualizer Styling
      this.canvasCtx.lineWidth = 2.5;
      const gradient = this.canvasCtx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, '#3B82F6'); // Electric blue
      gradient.addColorStop(0.5, '#00E5FF'); // Cyan
      gradient.addColorStop(1, '#7C3AED'); // Purple
      this.canvasCtx.strokeStyle = gradient;
      this.canvasCtx.beginPath();

      if (isPlaying && dataArray) {
        // Draw real-time frequencies
        const barWidth = width / bufferLength;
        let x = 0;
        
        for (let i = 0; i < bufferLength; i++) {
          const val = dataArray[i] / 255;
          const barHeight = val * height * 0.9;
          
          // Draw wave line linking nodes
          const y = height / 2 + (i % 2 === 0 ? barHeight / 2 : -barHeight / 2);
          
          if (i === 0) {
            this.canvasCtx.moveTo(x, y);
          } else {
            this.canvasCtx.lineTo(x, y);
          }
          x += barWidth;
        }
        // Smooth line link back to right edge
        this.canvasCtx.lineTo(width, height / 2);
        this.canvasCtx.stroke();
      } else {
        // Draw elegant standby wave
        const now = Date.now() * 0.004;
        this.canvasCtx.moveTo(0, height / 2);
        
        for (let i = 0; i < width; i++) {
          // Sine wave formula: amplitude, speed multiplier, frequency
          const amp = isPlaying ? 10 : 3;
          const cycleSpeed = isPlaying ? 2.5 : 1;
          const y = height / 2 + Math.sin(i * 0.05 + now * cycleSpeed) * amp * Math.sin(i * Math.PI / width);
          this.canvasCtx.lineTo(i, y);
        }
        this.canvasCtx.stroke();
      }
    };
    draw();
  }
}

// Instantiate player context on DOM load
window.addEventListener('DOMContentLoaded', () => {
  const app = new AURAApp();
  app.init();
  
  // Collapse sidebar layout by default on wide desktop screens to reveal cursor tilt behavior
  if (window.innerWidth > 900) {
    app.dom.playerCard.classList.remove('collapsed-view');
  }
});
