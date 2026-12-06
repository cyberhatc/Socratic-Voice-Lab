import type { Challenge, Persona, PersonaId } from "@/types/vectra";

export const PERSONAS: Persona[] = [
  {
    id: "socratic_ta",
    label: "Socratic TA",
    shortLabel: "TA",
    description: "Encouraging, probes fundamentals with guided questions.",
    voiceHint: "warm and curious",
  },
  {
    id: "red_team",
    label: "Red-Team Pentester",
    shortLabel: "RED TEAM",
    description: "Ruthless, hunts for exploit paths and weak assumptions.",
    voiceHint: "cold and skeptical",
  },
  {
    id: "faang_staff",
    label: "FAANG Staff Eng",
    shortLabel: "STAFF ENG",
    description: "Interrupts with scale, reliability, and operability pressure.",
    voiceHint: "direct and exacting",
  },
];

export const CHALLENGES: Challenge[] = [
  {
    id: "sql-injection-defense",
    title: "SQL Injection & Query Defense",
    subtitle: "Cybersecurity",
    domain: "AppSec",
    prompt:
      "Explain how a login request flows from a browser to a database, and how you prevent SQL injection along the way.",
    goal:
      "Show a safe path: client input -> server validation -> parameterized query -> database -> controlled response.",
    rubric: [
      "Mentions untrusted user input and validation/sanitization boundary",
      "Uses parameterized queries or prepared statements (not string concatenation)",
      "Includes authentication/database layer separation",
      "Handles errors without leaking sensitive DB details",
      "Mentions least-privilege DB account or defense-in-depth control",
    ],
    starterNodes: [
      { id: "n1", label: "User Browser", sublabel: "Submits login form", status: "missing" },
      { id: "n2", label: "API Server", sublabel: "Receives request", status: "missing" },
      { id: "n3", label: "Input Validation", sublabel: "Validate & normalize", status: "missing" },
      { id: "n4", label: "Parameterized Query", sublabel: "Prepared statement", status: "missing" },
      { id: "n5", label: "Database", sublabel: "Least-privilege account", status: "missing" },
    ],
    starterEdges: [
      { id: "e1", source: "n1", target: "n2", label: "POST /login", isFlawed: false },
      { id: "e2", source: "n2", target: "n3", label: "raw input", isFlawed: false },
      { id: "e3", source: "n3", target: "n4", label: "safe params", isFlawed: false },
      { id: "e4", source: "n4", target: "n5", label: "bound query", isFlawed: false },
    ],
    demoFlawedTranscript:
      "So the user types their username and password in the browser and we send it to the server. The server takes the input and builds a SQL query by concatenating the username and password into the string, then runs it against the database. If it matches, we log them in and return the result.",
    demoPatchedTranscript:
      "Okay, I need to fix that. The server should validate the input first, then use a parameterized prepared statement instead of string concatenation. The database account should be least privilege, and if auth fails we return a generic error without leaking SQL details.",
  },
  {
    id: "tcp-handshake-syn-flood",
    title: "TCP 3-Way Handshake & SYN Floods",
    subtitle: "Networking",
    domain: "Networking",
    prompt:
      "Walk through the TCP 3-way handshake and explain how a SYN flood attack disrupts it and how to mitigate it.",
    goal:
      "Model SYN -> SYN-ACK -> ACK, then show half-open queue exhaustion and a mitigation like SYN cookies or rate limiting.",
    rubric: [
      "Correctly orders SYN, SYN-ACK, ACK",
      "Explains server allocates state for half-open connections",
      "Identifies SYN flood as many spoofed SYNs exhausting backlog",
      "Mentions mitigation (SYN cookies, backlog tuning, rate limiting, firewall)",
      "Distinguishes legitimate clients from attack traffic or explains tradeoff",
    ],
    starterNodes: [
      { id: "n1", label: "Client", sublabel: "Initiates connection", status: "missing" },
      { id: "n2", label: "Server Listener", sublabel: "Port open", status: "missing" },
      { id: "n3", label: "Half-Open Queue", sublabel: "SYN backlog", status: "missing" },
      { id: "n4", label: "Established Session", sublabel: "State allocated", status: "missing" },
      { id: "n5", label: "Mitigation", sublabel: "SYN cookies / rate limit", status: "missing" },
    ],
    starterEdges: [
      { id: "e1", source: "n1", target: "n2", label: "SYN", isFlawed: false },
      { id: "e2", source: "n2", target: "n1", label: "SYN-ACK", isFlawed: false },
      { id: "e3", source: "n1", target: "n4", label: "ACK", isFlawed: false },
      { id: "e4", source: "n2", target: "n3", label: "allocates state", isFlawed: false },
      { id: "e5", source: "n5", target: "n3", label: "protects", isFlawed: false },
    ],
    demoFlawedTranscript:
      "The client sends a SYN to the server, the server sends back an ACK, and then the connection is established. A SYN flood happens when someone sends a lot of traffic, so we should just increase the server bandwidth to handle it.",
    demoPatchedTranscript:
      "Let me correct that. It's a three-step handshake: SYN, then SYN-ACK, then ACK. A SYN flood sends many spoofed SYNs that fill the half-open backlog so real clients can't connect. We can mitigate with SYN cookies, rate limiting, and firewall filtering instead of just adding bandwidth.",
  },
  {
    id: "oauth2-auth-code-flow",
    title: "OAuth2 Authorization Code Flow",
    subtitle: "System Design",
    domain: "Identity",
    prompt:
      "Explain the OAuth2 Authorization Code flow for signing a user into a web app using an identity provider.",
    goal:
      "Model user -> client app -> auth server -> callback with code -> token exchange -> API access, including state/PKCE and secret handling.",
    rubric: [
      "Separates browser/client, auth server, and resource/API server roles",
      "Uses authorization code redirect (not returning tokens directly to browser in basic flow)",
      "Mentions state parameter for CSRF protection and/or PKCE",
      "Exchanges code for token on backend using client secret securely",
      "Uses access token to call resource API and scopes/expiry awareness",
    ],
    starterNodes: [
      { id: "n1", label: "User Browser", sublabel: "Starts login", status: "missing" },
      { id: "n2", label: "Client App", sublabel: "Web backend", status: "missing" },
      { id: "n3", label: "Auth Server", sublabel: "Identity provider", status: "missing" },
      { id: "n4", label: "Token Endpoint", sublabel: "Code exchange", status: "missing" },
      { id: "n5", label: "Resource API", sublabel: "Protected data", status: "missing" },
    ],
    starterEdges: [
      { id: "e1", source: "n1", target: "n2", label: "click login", isFlawed: false },
      { id: "e2", source: "n2", target: "n3", label: "auth redirect + state", isFlawed: false },
      { id: "e3", source: "n3", target: "n2", label: "auth code callback", isFlawed: false },
      { id: "e4", source: "n2", target: "n4", label: "code + secret/PKCE", isFlawed: false },
      { id: "e5", source: "n4", target: "n2", label: "access token", isFlawed: false },
      { id: "e6", source: "n2", target: "n5", label: "Bearer token", isFlawed: false },
    ],
    demoFlawedTranscript:
      "The user clicks login and our frontend redirects to Google. Google authenticates them and sends the access token back in the URL to the browser. Then we store that token in localStorage and the frontend calls the API directly with the client secret embedded in the JavaScript.",
    demoPatchedTranscript:
      "I need to fix that. The auth server should return an authorization code to our backend callback, not the access token to the browser. We include a state parameter for CSRF and use PKCE. Our backend exchanges the code for tokens using the client secret server-side, then uses the access token to call the API.",
  },
];

export function getChallengeById(id: string): Challenge {
  return CHALLENGES.find((c) => c.id === id) ?? CHALLENGES[0];
}

export function getPersonaById(id: PersonaId): Persona {
  return PERSONAS.find((p) => p.id === id) ?? PERSONAS[0];
}
