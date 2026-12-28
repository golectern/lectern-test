/* Slides and live: connection settings. */
window.Hub = window.Hub || {};
window.Hub.CONFIG = {
  publicUrl: '',      // empty = the address this page was opened from
  peerServer: null,   // empty = the free public PeerJS server
  teacherHash: '',
  turn: null,         // relay for strict Wi-Fi, e.g. { username: '', credential: '', host: 'global.relay.metered.ca' }
};
