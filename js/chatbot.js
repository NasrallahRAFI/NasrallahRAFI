/*!
 * Ask Rafi — floating chat widget
 * ------------------------------------------------------------------
 * Drop-in, dependency-light chat widget. Self-injects its own markup
 * and styles, so it can be included on any page with a single
 * <script src="chatbot.js" defer></script> tag.
 *
 * Optional page dependencies (widget still works without them):
 *   - Tailwind CSS   — utility classes used throughout the markup
 *   - Lucide Icons   — https://unpkg.com/lucide  (window.lucide.createIcons)
*   - marked         — js/vendor/marked.min.js
*   - DOMPurify      — js/vendor/purify.min.js
 * marked + DOMPurify enable rich Markdown replies; without them the
 * widget safely falls back to plain text.
 *
 * Backend contract (unchanged from the original integration):
 *   POST {API_URL}  { messages: [{role, content}], contextUrl }
 *   -> 200 { reply: string }
 *   -> 4xx/5xx { code?, error? }
 * ------------------------------------------------------------------
 */
(function () {
    'use strict';

    // Guard against the script being included more than once on a page.
    if (window.__nrChatbotInitialized) return;
    window.__nrChatbotInitialized = true;

    const script = document.currentScript;
    const siteRoot = new URL('../', script?.src || new URL('js/chatbot.js', document.baseURI));
    const isolated = script?.hasAttribute('data-isolated');
    let widgetRoot = document;

    document.addEventListener('DOMContentLoaded', init);

    // ---------------------------------------------------------------
    // Config
    // ---------------------------------------------------------------
    const CONFIG = {
        API_URL: 'https://api.nasrallahrafi.me/api/v1/chat',
        TURNSTILE_SITE_KEY: '0x4AAAAAAFRlIVapfFq-tt9j',
        STORAGE_KEY: 'nr-chatbot-state-v2',
        UNREAD_STORAGE_KEY: 'nr-chatbot-unread-v1',
        MAX_UNREAD_COUNT: 99,
        STORAGE_TTL_MS: 24 * 60 * 60 * 1000, // conversations older than this start fresh
        MAX_MESSAGE_LENGTH: 2000,
        MAX_HISTORY_SENT: 20,       // trims the payload sent to the backend on long threads
        REQUEST_TIMEOUT_MS: 45000,
        TYPING_DELAY_MS: 450,
        TYPEWRITER_MAX_MS: 900,     // reveal is capped so long replies don't feel sluggish
        MAX_TEXTAREA_PX: 120,
        CTA_TRIGGER_TURN: 3,        // assistant reply count before showing recruiter CTA card
        MAX_PERSISTED_HISTORY: 40,
        MAX_PERSISTED_CONTENT_LENGTH: 12000,
        API_HEALTH_URL: 'https://api.nasrallahrafi.me/api/v1/health/live',
        API_HEALTH_TIMEOUT_MS: 3000,
        API_HEALTH_INTERVAL_MS: 60000
    };

    const PAGE_CONTENT = {
        default: {
            en: {
                suggestions: [
                    'Give me a quick overview',
                    "Walk me through Rafi's key projects",
                    "What are Rafi's core technical skills?",
                    'How do I get in touch with Rafi?'
                ]
            },
            fr: {
                suggestions: [
                    'Donnez-moi un aperçu rapide',
                    'Présentez-moi les projets clés de Rafi',
                    'Quelles sont les compétences techniques de Rafi ?',
                    'Comment contacter Rafi ?'
                ]
            }
        },
        bms: {
            en: {
                suggestions: [
                    'Give me a recruiter summary of this project',
                    'What did Rafi actually build?',
                    'Show me the evidence behind the SOC work',
                    'How does this project demonstrate his skills?'
                ]
            },
            fr: {
                suggestions: [
                    'Donnez-moi un résumé recruteur de ce projet',
                    "Qu'a réellement construit Rafi ?",
                    "Montrez-moi les preuves liées à l'estimation du SOC",
                    'Quelles compétences ce projet démontre-t-il ?'
                ]
            }
        },
        waveguide: {
            en: {
                suggestions: [
                    'Give me a recruiter summary of this project',
                    'What was Rafi responsible for?',
                    'What technical evidence is available?',
                    'Which skills does this project demonstrate?'
                ]
            },
            fr: {
                suggestions: [
                    'Donnez-moi un résumé recruteur de ce projet',
                    'Quelle était la responsabilité de Rafi ?',
                    'Quelles preuves techniques sont disponibles ?',
                    'Quelles compétences ce projet démontre-t-il ?'
                ]
            }
        },
        thermal: {
            en: {
                suggestions: [
                    'Explain the thermal model',
                    'What simulation tools were used?',
                    'What were the key findings?',
                    'How does this connect to the BMS work?'
                ]
            },
            fr: {
                suggestions: [
                    'Expliquez le modèle thermique',
                    'Quels outils de simulation ont été utilisés ?',
                    'Quels sont les résultats clés ?',
                    'Quel est le lien avec le projet BMS ?'
                ]
            }
        },
        rendezvous: {
            en: {
                suggestions: [
                    'Explain the Clohessy-Wiltshire dynamics',
                    'What is a Luenberger observer?',
                    'How does this apply to spacecraft rendezvous?',
                    "What's the status of this research?"
                ]
            },
            fr: {
                suggestions: [
                    'Expliquez la dynamique de Clohessy-Wiltshire',
                    "Qu'est-ce qu'un observateur de Luenberger ?",
                    'Comment cela s’applique-t-il au rendez-vous spatial ?',
                    'Où en est cette recherche ?'
                ]
            }
        },
        internship: {
            en: {
                suggestions: [
                    'Summarize this SMCV experience for a recruiter',
                    'Open the PLC/HMI evidence',
                    'Review what Rafi designed and validated',
                    'How can I contact Rafi?'
                ]
            },
            fr: {
                suggestions: [
                    'Résumez cette expérience SMCV pour un recruteur',
                    'Ouvrir les preuves PLC/IHM',
                    'Voir ce que Rafi a conçu et validé',
                    'Comment contacter Rafi ?'
                ]
            }
        }
    };

    const LOCAL_EVIDENCE_REPLIES = {
        default: {
            en: {
                summary: `Rafi is an electrical engineer and PhD researcher at UM6P. He studies how embedded electronics and connected sensors can make batteries more reliable in electric vehicles.

At Emove Véhicules, he investigated why scooters sometimes shut down while the gauge still showed 20% charge.

[Education](#academic-background) · [Work experience](#work-experience)`,
                projects: `Here are three ways to explore Rafi’s work.

- [Smart BMS](project-smart-bms.html) follows a scooter battery problem from simulation to circuit board design.
- [Acoustic drone detection](project-drone-detection.html) shows how the team compressed a desktop model for an emulated ESP32.
- [Smart water meter](project-smart-water-meter.html) lets you follow the piston through a full cycle.

[See all projects](#projects)`,
                skills: `Rafi works across electronics, software and industrial automation.

- **Embedded systems** — STM32 firmware, PCB design in Altium and battery monitoring.
- **Modeling** — battery state estimation, machine learning and thermal simulation.
- **Automation** — Siemens PLCs, operator interfaces and industrial telemetry.

[Skills and tools](#skills) · [Work experience](#work-experience)`
            },
            fr: {
                summary: `Rafi est ingénieur en génie électrique et doctorant à l’UM6P. Il étudie comment les systèmes embarqués et les capteurs connectés peuvent améliorer la fiabilité des batteries des véhicules électriques.

Chez Emove Véhicules, il a cherché pourquoi des scooters s’arrêtaient alors que la jauge affichait encore 20 % de charge.

[Formation](#academic-background) · [Expériences](#work-experience)`,
                projects: `Voici trois projets de Rafi à découvrir.

- [BMS intelligent](project-smart-bms-fr.html) suit une panne de scooter de la simulation à la conception de la carte électronique.
- [Détection acoustique de drones](project-drone-detection-fr.html) montre comment l’équipe a réduit un modèle pour un ESP32 émulé.
- [Compteur d’eau intelligent](project-smart-water-meter-fr.html) permet de suivre le piston sur un cycle complet.

[Voir tous les projets](#projects)`,
                skills: `Rafi travaille en électronique, programmation et automatisation industrielle.

- **Systèmes embarqués** — programmation STM32, cartes sous Altium et suivi des batteries.
- **Modélisation** — estimation de charge, apprentissage automatique et simulation thermique.
- **Automatisation** — automates Siemens, interfaces opérateur et télémétrie industrielle.

[Compétences et outils](#skills) · [Expériences](#work-experience)`
            }
        },
        bms: {
            en: {
                summary: `This Smart BMS project addresses premature power cut-offs and unreliable SOC estimation in electric mobility through a combined algorithm, embedded-hardware, and validation workflow.

**Strongest evidence**
- Hybrid ECM 3RC + UKF + LSTM residual observer.
- 12 MiL test scenarios, including dynamic load, 80% SOH aging, and sensor bias/noise.
- RMSE results below 1% in the highlighted scenarios.
- STM32H743VIT6 industrial architecture with BQ76952 protection and LTC3300-1 active balancing.

[Review the engineering workflow](#engineering-workflow) · [See the problem statement](#problem-statement) · [See the board](#hardware)`,
                build: `Rafi built a complete Smart BMS engineering stack: a digital-twin battery model, hybrid SOC estimator, simplified HiL prototype, and 6-layer industrial PCB architecture.

The embedded architecture uses STM32H743VIT6, a BQ76952PFBR AFE, LTC3300-1 bidirectional active balancing, CAN integration, and protected power switching.

[Review the workflow and hardware evidence](#engineering-workflow) · [See the board](#hardware)`,
                soc: `The SOC work combines an ECM 3RC physical model with an Unscented Kalman Filter and an LSTM residual observer. The page documents validation across 12 MiL scenarios, including dynamic loads, battery aging at 80% SOH, and sensor bias/noise.

[Review the SOC workflow](#engineering-workflow) · [See the original problem](#problem-statement) · [Explore the project scope](#validation)`
            },
            fr: {
                summary: `Ce projet Smart BMS traite les coupures prématurées et l’estimation instable du SOC dans la mobilité électrique grâce à une démarche combinant algorithmes, matériel embarqué et validation.

**Preuves principales**
- Observateur hybride ECM 3RC + UKF + résidu LSTM.
- 12 scénarios de test MiL : charge dynamique, vieillissement à 80 % SOH et biais/bruit capteurs.
- Résultats RMSE inférieurs à 1 % dans les scénarios présentés.
- Architecture industrielle STM32H743VIT6 avec protection BQ76952 et équilibrage actif LTC3300-1.

[Consulter le flux d’ingénierie](#engineering-workflow) · [Voir la problématique](#problem-statement) · [Voir la carte](#hardware)`,
                build: `Rafi a construit une chaîne Smart BMS complète : modèle de batterie numérique, estimateur hybride du SOC, prototype HiL simplifié et architecture de PCB industriel 6 couches.

L’architecture embarquée utilise STM32H743VIT6, un AFE BQ76952PFBR, l’équilibrage bidirectionnel LTC3300-1, une intégration CAN et une commutation de puissance protégée.

[Consulter les preuves du flux et du matériel](#engineering-workflow) · [Voir la carte](#hardware)`,
                soc: `Le travail sur le SOC combine un modèle physique ECM 3RC, un filtre de Kalman non linéaire UKF et un observateur résiduel LSTM. La page documente 12 scénarios MiL, dont les charges dynamiques, le vieillissement à 80 % SOH et les biais/bruits de mesure.

[Consulter le flux SOC](#engineering-workflow) · [Voir la problématique initiale](#problem-statement) · [Explorer le périmètre du projet](#validation)`
            }
        },
        internship: {
            en: {
                // Hidden from visitor answers and kept in source: [View supervisor evaluation](#evaluation)
                summary: `Rafi is an electrical and industrial-systems engineer whose SMCV internship combined industrial automation, mechanical design, thermal analysis, and workstation troubleshooting.

**Strongest evidence**
- PLC/HMI: Siemens S7-1200 sequence logic and TIA Portal operator screens.
- Mechanical design: Autodesk Inventor concepts for a nut-insertion arm and pneumatic press.
- Thermal analysis: ANSYS-based heating validation for the insertion process.
- Industrial result: recovered stable meter-configuration workstations.

[Open the PLC/HMI evidence](#section-1) · [Review engineering deliverables](#section-2)`,
                plc: `At SMCV, Rafi worked with Siemens S7-1200 and TIA Portal to develop sequence logic and HMI screens for an industrial insertion process.

[Open SMCV PLC/HMI evidence](#section-1) · [View the press HMI and thermal evidence](#press) · [Review engineering deliverables](#section-2)`,
                // Hidden from visitor answers and kept in source: [View the supervisor evaluation](#evaluation)
                design: `Rafi designed and assessed two insertion concepts: a manual mechanical arm and a pneumatic press concept. The work connected Autodesk Inventor modelling, PLC/HMI control logic, and thermal validation.

[Open the mechanical design evidence](#section-2) · [Review the press design](#press)`
            },
            fr: {
                // Masqué des réponses aux visiteurs et conservé dans le code : [Voir l’évaluation du superviseur](#evaluation)
                summary: `Rafi est un ingénieur en génie électrique et systèmes industriels. Son stage chez SMCV a combiné automatisation industrielle, conception mécanique, analyse thermique et dépannage de postes de travail.

**Preuves principales**
- PLC/IHM : logique séquentielle Siemens S7-1200 et écrans opérateur sous TIA Portal.
- Conception mécanique : concepts Autodesk Inventor pour un bras d’insertion et une presse pneumatique.
- Analyse thermique : validation du chauffage du procédé d’insertion avec ANSYS.
- Résultat industriel : stabilisation des postes de configuration des compteurs.

[Ouvrir les preuves PLC/IHM](#section-1) · [Consulter les livrables d’ingénierie](#section-2)`,
                plc: `Chez SMCV, Rafi a travaillé avec Siemens S7-1200 et TIA Portal pour développer la logique séquentielle et les écrans IHM d’un procédé industriel d’insertion.

[Ouvrir les preuves PLC/IHM](#section-1) · [Voir les preuves IHM de la presse et l’analyse thermique](#press) · [Consulter les livrables d’ingénierie](#section-2)`,
                // Masqué des réponses aux visiteurs et conservé dans le code : [Voir l’évaluation du superviseur](#evaluation)
                design: `Rafi a conçu et évalué deux concepts d’insertion : un bras mécanique manuel et un concept de presse pneumatique. Le travail a relié la modélisation Autodesk Inventor, la logique de commande PLC/IHM et la validation thermique.

[Ouvrir les preuves de conception mécanique](#section-2) · [Consulter la conception de la presse](#press)`
            }
        }
    };

    const UI_COPY = {
        en: {
            identity: 'Rafi’s AI assistant',
            intro: 'Explore Rafi’s work',
            topics: 'Topics', back: 'Back to chat', verify: 'Human verification',
            hint: 'Pick a topic or ask your own question.',
            checking: 'Connecting…',
            dialogLabel: "Chat with JARVIS — Rafi's AI Assistant",
            online: 'Live chat available',
            offline: 'Offline',
            apiUnavailable: 'Live chat unavailable',
            openChat: 'Open JARVIS assistant',
            closeChat: 'Close chat',
            clearConversation: 'Clear conversation',
            sendMessage: 'Send message',
            message: 'Message',
            inputPlaceholder: 'Ask JARVIS…',
            typing: 'Typing...',
            newMessages: 'Jump to latest',
            copy: 'Copy',
            copied: 'Copied!',
            copyCode: 'Copy Code',
            copyFailed: 'Copy failed — select the text manually',
            regenerate: 'Regenerate',
            tryAgain: 'Try again',
            cancel: 'Cancel',
            emailRafi: 'Email Rafi',
            viewLinkedIn: 'View LinkedIn',
            exploreProject: 'Explore another project',
            offlineBanner: 'You’re offline. Topics still work.',
            privacy: 'Avoid sensitive details.',
            mistakes: 'AI can make mistakes',
            unexpected: 'An unexpected error occurred. Please try again.',
            offlineError: 'You’re offline. Reconnect and try again.',
            cancelled: 'Message cancelled.',
            dailyLimit: 'The daily chat limit has been reached. Please try again tomorrow.',
            rateLimit: "You're sending messages too fast.",
            tooManyRequests: 'Too many requests. Please try again later.',
            providerOverloaded: 'The AI provider is currently overloaded.',
            chatBusy: 'Chat is busy right now. Please try again shortly.',
            verificationError: 'Human verification could not finish. Please try again.',
            timeout: 'The request timed out. Please try again.',
            networkError: 'Network error. Please check your connection and try again.',
            errorFallback: 'In the meantime, feel free to email Rafi directly at',
            interested: 'Interested in Rafi’s work?',
            ctaDescription: 'Explore the project evidence or contact Rafi about a potential collaboration.',
            assistantReplied: 'Assistant replied: '
        },
        fr: {
            identity: 'Assistant IA de Rafi',
            intro: 'Découvrir le travail de Rafi',
            topics: 'Sujets', back: 'Discussion', verify: 'Vérification humaine',
            hint: 'Choisissez un sujet ou posez votre question.',
            checking: 'Connexion…',
            dialogLabel: 'Discussion avec JARVIS — Assistant IA de Rafi',
            online: 'Chat disponible',
            offline: 'Hors ligne',
            apiUnavailable: 'Chat indisponible',
            openChat: 'Ouvrir l’assistant JARVIS',
            closeChat: 'Fermer le chat',
            clearConversation: 'Effacer la conversation',
            sendMessage: 'Envoyer le message',
            message: 'Message',
            inputPlaceholder: 'Votre question…',
            typing: "En train d'écrire...",
            newMessages: 'Dernier message',
            copy: 'Copier',
            copied: 'Copié !',
            copyCode: 'Copier le code',
            copyFailed: 'Échec de la copie — sélectionnez le texte manuellement',
            regenerate: 'Régénérer',
            tryAgain: 'Réessayer',
            cancel: 'Annuler',
            emailRafi: 'Envoyer un e-mail à Rafi',
            viewLinkedIn: 'Voir LinkedIn',
            exploreProject: 'Explorer un autre projet',
            offlineBanner: 'Hors ligne. Les sujets restent accessibles.',
            privacy: 'Évitez les données privées.',
            mistakes: 'L’IA peut se tromper',
            unexpected: 'Une erreur inattendue s’est produite. Veuillez réessayer.',
            offlineError: 'Vous êtes hors ligne. Reconnectez-vous et réessayez.',
            cancelled: 'Message annulé.',
            dailyLimit: 'La limite quotidienne du chat est atteinte. Veuillez réessayer demain.',
            rateLimit: 'Vous envoyez des messages trop rapidement.',
            tooManyRequests: 'Trop de requêtes. Veuillez réessayer plus tard.',
            providerOverloaded: 'Le fournisseur d’IA est actuellement surchargé.',
            chatBusy: 'Le chat est occupé. Veuillez réessayer dans quelques instants.',
            verificationError: 'La vérification humaine n’a pas pu se terminer. Veuillez réessayer.',
            timeout: 'La requête a expiré. Veuillez réessayer.',
            networkError: 'Erreur réseau. Veuillez vérifier votre connexion et réessayer.',
            errorFallback: 'En attendant, vous pouvez écrire directement à Rafi à l’adresse',
            interested: 'Le travail de Rafi vous intéresse ?',
            ctaDescription: 'Explorez les preuves des projets ou contactez Rafi au sujet d’une éventuelle collaboration.',
            assistantReplied: 'Réponse de l’assistant : '
        }
    };

    // ---------------------------------------------------------------
    // State (module-scoped, populated in init)
    // ---------------------------------------------------------------
    let toggleBtn, closeBtn, clearBtn, windowEl, form, input, messages,
        sendBtn, stopBtn, scrollFab, charCounter, offlineBanner,
        statusText, statusDot, topicsBtn, greeting, announcer, badgeEl;

    let isChatOpen = false;
    let isWaiting = false;
    let turnstileScriptPromise = null;
    let hasInteracted = false;
    let manualCancel = false;
    let hasShownCtaCard = false;
    let unreadCount = 0;
    let history = [];
    let currentController = null;
    let saveTimer = null;
    let lastFocusedBeforeOpen = null;
    let closeAnimationTimeoutId = null;
    let markdownLibsPromise = null;
    let connectionState = 'online';
    let apiHealthTimer = null;
    let apiHealthController = null;
    let pendingChipTimer = null;
    let scrollFrame = null;
    let pendingSmoothScroll = false;
    let isRestoring = false;
    let formatRestored = null;
    const analyticsQueue = [];

    function loadMarkdownLibs() {
        if (window.marked && window.DOMPurify) return Promise.resolve();
        if (markdownLibsPromise) return markdownLibsPromise;

        const libraries = [
            { globalName: 'marked', src: 'js/vendor/marked.min.js', integrity: 'sha384-NNQgBjjuhtXzPmmy4gurS5X7P4uTt1DThyevz4Ua0IVK5+kazYQI1W27JHjbbxQz' },
            { globalName: 'DOMPurify', src: 'js/vendor/purify.min.js', integrity: 'sha384-rneZSW/1QE+3/U5/u+/7eRNi/tRc+SzS+yXy36fltr1tDN9EHaVo1Bwz2Z8o8DA4' }
        ];
        markdownLibsPromise = Promise.all(libraries.map(function (library) {
            if (window[library.globalName]) return Promise.resolve();
            const existing = document.querySelector('script[data-chatbot-vendor="' + library.globalName + '"]');
            if (existing) return new Promise(function (resolve, reject) {
                existing.addEventListener('load', resolve, { once: true });
                existing.addEventListener('error', reject, { once: true });
            });
            return new Promise(function (resolve, reject) {
                const script = document.createElement('script');
                script.src = new URL(library.src, siteRoot).href;
                script.async = true;
                // Local previews cannot use CORS for adjacent file URLs.
                if (siteRoot.protocol !== 'file:') {
                    script.integrity = library.integrity;
                    script.crossOrigin = 'anonymous';
                }
                script.dataset.chatbotVendor = library.globalName;
                script.addEventListener('load', resolve, { once: true });
                script.addEventListener('error', event => {
                    script.remove();
                    reject(event);
                }, { once: true });
                document.head.appendChild(script);
            });
        })).catch(function (error) {
            markdownLibsPromise = null;
            console.warn('[chatbot] Markdown libraries could not be loaded:', error);
        });
        return markdownLibsPromise;
    }

    // The short labels are separate from the complete questions sent in chat.
    const TOPICS = {
        default: [['About Rafi', 'Featured projects', 'Technical skills'],
                  ['À propos de Rafi', 'Projets clés', 'Compétences techniques']],
        bms: [['Project overview', 'What Rafi built', 'Charge estimation results'],
              ['Le projet en bref', 'Réalisations de Rafi', 'Estimation de la charge']],
        internship: [['Internship overview', 'PLC and operator screens', 'Design and testing'],
                     ['Le stage en bref', 'Automate et écrans IHM', 'Conception et essais']],
        thermal: [['Thermal model', 'Simulation tools', 'Key findings', 'Link to battery research'],
                  ['Modèle thermique', 'Outils de simulation', 'Résultats', 'Lien avec les batteries']],
        rendezvous: [['Orbital dynamics', 'Luenberger observer', 'Spacecraft rendezvous', 'Research status'],
                     ['Dynamique orbitale', 'Observateur de Luenberger', 'Rendez-vous orbital', 'Avancement']],
        waveguide: [['Project overview', 'Rafi’s contribution', 'Simulation results', 'Skills used'],
                    ['Le projet en bref', 'Contribution de Rafi', 'Résultats de simulation', 'Compétences']]
    };

    function getWidgetCopy(key = getPageKey()) {
        const lang = getClientLang();
        return { ...UI_COPY[lang], ...PAGE_CONTENT[key][lang], lang, pageKey: key,
            topicsList: TOPICS[key][lang === 'fr' ? 1 : 0] };
    }

    function getPageKey() {
        const path = window.location.pathname.toLowerCase();
        if (path.includes('project-smart-bms')) return 'bms';
        if (path.includes('project-waveguide')) return 'waveguide';
        if (path.includes('project-thermal')) return 'thermal';
        if (path.includes('project-rendezvous')) return 'rendezvous';
        if (path.includes('internship-smcv')) return 'internship';
        return 'default';
    }

    // Stable, controlled page identity for page-aware retrieval. The backend
    // rejects values outside its own allowlist; pathname mapping keeps older
    // pages working until they are rebuilt with data-chatbot-page attributes.
    function getChatbotPageId() {
        var configured = document.body && document.body.dataset ? document.body.dataset.chatbotPage : '';
        if (configured) return configured;
        var path = window.location.pathname.toLowerCase();
        var mappings = [
            ['internship-smcv', 'internship-smcv'], ['internship-onee', 'internship-onee'],
            ['apprenticeship-rafi', 'apprenticeship'],
            ['project-smart-bms', 'project-smart-bms'], ['project-thermal', 'project-thermal'],
            ['project-waveguide', 'project-waveguide'], ['project-rendezvous', 'project-rendezvous']
        ];
        for (var i = 0; i < mappings.length; i++) if (path.indexOf(mappings[i][0]) !== -1) return mappings[i][1];
        return 'homepage';
    }

    function topicCopy() {
        const page = getPageKey();
        return getWidgetCopy(connectionState === 'online' || LOCAL_EVIDENCE_REPLIES[page] ? page : 'default');
    }

    function getLocalEvidenceReply(text, copy) {
        // Pages without built-in project answers can still offer profile topics.
        if (!LOCAL_EVIDENCE_REPLIES[copy.pageKey]) copy = getWidgetCopy('default');
        const replies = LOCAL_EVIDENCE_REPLIES[copy.pageKey]?.[copy.lang];
        if (!replies) return null;
        if (text === copy.suggestions[0]) return replies.summary;
        if (text === copy.suggestions[1]) return replies.plc || replies.projects || replies.build;
        if (text === copy.suggestions[2]) return replies.design || replies.skills || replies.soc;
        return null;
    }

    // ---------------------------------------------------------------
    // Analytics Helper
    // ---------------------------------------------------------------
    function trackEvent(eventName, payload) {
        payload = payload || {};
        const event = Object.assign({}, payload, { event: eventName, timestamp: Date.now() });
        try {
            if (typeof window.gtag === 'function') {
                window.gtag('event', eventName, event);
            } else {
                analyticsQueue.push(event);
                if (analyticsQueue.length > 50) analyticsQueue.shift();
                if (window.__NR_CHATBOT_DEBUG__) {
                    window.__nrChatbotAnalyticsQueue = analyticsQueue;
                }
            }
        } catch (e) {
            analyticsQueue.push(event);
            if (analyticsQueue.length > 50) analyticsQueue.shift();
            if (window.__NR_CHATBOT_DEBUG__) {
                window.__nrChatbotAnalyticsQueue = analyticsQueue;
            }
        }
    }

    // ---------------------------------------------------------------
    // Init
    // ---------------------------------------------------------------
    function init() {
        injectMarkup();
        cacheDom();
        wireEvents();
        setupVisualViewport();
        restoreConversation();
        loadUnreadCount();
        setOfflineState(!navigator.onLine);
        refreshIcons();
    }

    function injectMarkup() {
        if (widgetRoot.getElementById('chatbot-container')) return;
        const styles = document.createElement('link');
        styles.rel = 'stylesheet';
        styles.href = new URL('css/chatbot.css?v=1', siteRoot).href;
        if (!isolated) {
            document.head.appendChild(styles);
            document.body.insertAdjacentHTML('beforeend', widgetMarkup());
            return;
        }

        // Standalone pages have their own layouts. Keep the widget's utilities local.
        const host = document.createElement('div');
        host.id = 'jarvis-widget';
        document.body.appendChild(host);
        widgetRoot = host.attachShadow({ mode: 'open' });
        widgetRoot.innerHTML = widgetMarkup();
        const utilities = document.createElement('link');
        utilities.rel = 'stylesheet';
        utilities.href = new URL('css/tailwind.min.css', siteRoot).href;
        widgetRoot.prepend(utilities, styles);
    }

    function cacheDom() {
        toggleBtn = widgetRoot.getElementById('chatbot-toggle-btn');
        closeBtn = widgetRoot.getElementById('chatbot-close-btn');
        clearBtn = widgetRoot.getElementById('chatbot-clear-btn');
        windowEl = widgetRoot.getElementById('chatbot-window');
        form = widgetRoot.getElementById('chatbot-form');
        input = widgetRoot.getElementById('chatbot-input');
        messages = widgetRoot.getElementById('chatbot-messages');
        sendBtn = widgetRoot.getElementById('chatbot-send-btn');
        stopBtn = widgetRoot.getElementById('chatbot-stop-btn');
        scrollFab = widgetRoot.getElementById('chatbot-scroll-fab');
        charCounter = widgetRoot.getElementById('chatbot-char-counter');
        offlineBanner = widgetRoot.getElementById('chatbot-offline-banner');
        statusText = widgetRoot.getElementById('chatbot-status-text');
        statusDot = widgetRoot.getElementById('chatbot-status-dot');
        topicsBtn = widgetRoot.getElementById('chatbot-topics-btn');
        greeting = widgetRoot.getElementById('chatbot-greeting');
        announcer = widgetRoot.getElementById('chatbot-sr-announcer');
        badgeEl = widgetRoot.getElementById('chatbot-badge');
    }

    // ---------------------------------------------------------------
    // Markup (template strings, no framework dependency)
    // ---------------------------------------------------------------
    function jarvisMark() {
        return `<svg class="jr-mark" viewBox="0 0 40 40" aria-hidden="true" fill="none">
            <circle cx="20" cy="20" r="18.5" stroke="currentColor" stroke-opacity=".32"/>
            <ellipse cx="20" cy="20" rx="20" ry="8" transform="rotate(-38 20 20)" stroke="currentColor" stroke-width="1.2"/>
            <path fill="currentColor" d="M20 7c1.4 9 4 11.6 13 13-9 1.4-11.6 4-13 13-1.4-9-4-11.6-13-13 9-1.4 11.6-4 13-13Z"/>
            <circle cx="33.6" cy="6.5" r="2.2" fill="currentColor"/>
        </svg>`;
    }

    function widgetMarkup() {
        const copy = getWidgetCopy();
        return `<div id="chatbot-container">
            <div id="chatbot-window" class="hidden" role="dialog" tabindex="-1" aria-label="${copy.dialogLabel}">
                <div class="jr-header">
                    ${jarvisMark()}
                    <div class="jr-brand">
                        <strong>JARVIS</strong>
                        <span>${copy.identity}</span>
                    </div>
                    <button id="chatbot-clear-btn" type="button" hidden aria-label="${copy.clearConversation}" title="${copy.clearConversation}">
                        <i data-lucide="trash-2" aria-hidden="true"></i>
                    </button>
                    <button id="chatbot-close-btn" type="button" aria-label="${copy.closeChat}" title="${copy.closeChat}">
                        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M5 19 19 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
                    </button>
                </div>
                <div id="chatbot-offline-banner" class="hidden" role="status">${copy.offlineBanner}</div>
                <div class="jr-thread">
                    <div id="chatbot-messages" hidden role="log" aria-label="Conversation"></div>
                    <button id="chatbot-scroll-fab" type="button" class="hidden" aria-label="${copy.newMessages}" title="${copy.newMessages}">
                        <i data-lucide="arrow-down" aria-hidden="true"></i>
                    </button>
                    ${greetingBlockHTML()}
                </div>
                <div class="jr-composer">
                    <div class="jr-tools">
                        <span class="jr-status"><span id="chatbot-status-dot"></span><span id="chatbot-status-text" aria-live="polite"></span></span>
                        <button id="chatbot-topics-btn" type="button" aria-controls="chatbot-greeting" aria-expanded="true" hidden>
                            <i data-lucide="list" aria-hidden="true"></i><span>${copy.topics}</span>
                        </button>
                    </div>
                    <form id="chatbot-form">
                        <textarea id="chatbot-input" rows="1" maxlength="${CONFIG.MAX_MESSAGE_LENGTH}" placeholder="${copy.inputPlaceholder}" aria-label="${copy.message}"></textarea>
                        <span id="chatbot-char-counter" class="hidden"></span>
                        <button type="submit" id="chatbot-send-btn" disabled aria-label="${copy.sendMessage}">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                        </button>
                        <button type="button" id="chatbot-stop-btn" class="hidden" aria-label="${copy.cancel}" title="${copy.cancel}">
                            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="2" fill="currentColor"/></svg>
                        </button>
                    </form>
                    <div id="chatbot-turnstile" role="group" aria-label="${copy.verify}"></div>
                    <p class="jr-privacy">${copy.mistakes} · ${copy.privacy}</p>
                </div>
            </div>
            <button id="chatbot-toggle-btn" type="button" aria-labelledby="chatbot-toggle-label" aria-expanded="false" aria-controls="chatbot-window">
                ${jarvisMark()}
                <span id="chatbot-toggle-label" class="sr-only">${copy.openChat}</span>
                <span id="chatbot-badge" class="hidden" aria-hidden="true"></span>
            </button>
        </div>
        <div id="chatbot-sr-announcer" class="sr-only" aria-live="polite" aria-atomic="true"></div>`;
    }

    function greetingBlockHTML() {
        const copy = topicCopy();
        const fr = copy.lang === 'fr';
        const intro = copy.pageKey === 'bms' ? (fr ? 'Le BMS intelligent' : 'Smart battery management')
            : copy.pageKey === 'internship' ? (fr ? 'Le stage chez SMCV' : 'Rafi’s work at SMCV') : copy.intro;
        const icons = ['user-round', 'layers-3', 'cpu', 'lightbulb'];
        const chips = copy.topicsList.map((title, i) => {
            const prompt = copy.suggestions[i].replace(/"/g, '&quot;');
            return `<button type="button" class="suggestion-chip" data-prompt="${prompt}">
                <i data-lucide="${icons[i]}" aria-hidden="true"></i>
                <span>${title}</span>
                <i data-lucide="arrow-up-right" aria-hidden="true"></i>
            </button>`;
        }).join('');
        return `<div id="chatbot-greeting" data-page="${copy.pageKey}">
            <h3>${intro}</h3>
            <p>${copy.hint}</p>
            <div id="chatbot-suggestions">${chips}</div>
            <div class="jr-contact">
                <a href="mailto:nasrollahrafi@gmail.com"><i data-lucide="mail" aria-hidden="true"></i>${copy.emailRafi}</a>
                <a href="https://www.linkedin.com/in/nasrallah-rafi-4834862a2" rel="noopener noreferrer" target="_blank"><i data-lucide="external-link" aria-hidden="true"></i>LinkedIn</a>
            </div>
        </div>`;
    }

    function avatarHTML() {
        return '<span class="jr-avatar" aria-hidden="true">' + jarvisMark() + '</span>';
    }


    // ---------------------------------------------------------------
    // Event wiring
    // ---------------------------------------------------------------
    function wireEvents() {
        toggleBtn.addEventListener('click', toggleChat);
        closeBtn.addEventListener('click', toggleChat);
        topicsBtn.addEventListener('click', () => {
            showTopics(greeting.hidden);
            if (!greeting.hidden) greeting.querySelector('button').focus({ preventScroll: true });
        });
        clearBtn.addEventListener('click', clearConversation);

        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && isChatOpen) {
                if (hasInteracted && !greeting.hidden) showTopics(false);
                else toggleChat();
            }
            if (e.key === 'Tab' && isChatOpen) trapFocus(e);
        });

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            sendMessage(input.value);
        });

        input.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                e.preventDefault();
                sendMessage(input.value);
            }
        });

        input.addEventListener('input', function () {
            autoGrowInput();
            updateCharCounter();
        });

        stopBtn.addEventListener('click', function () {
            if (currentController) {
                manualCancel = true;
                currentController.abort();
            }
        });

        scrollFab.addEventListener('click', function () {
            scrollToBottom(true);
        });

        messages.addEventListener('scroll', function () {
            scrollFab.classList.toggle('hidden', isNearBottom());
        });

        windowEl.addEventListener('click', function (e) {
            const anchor = e.target.closest('a[href]');
            if (anchor && !anchor.target && anchor.hash && anchor.pathname === location.pathname) toggleChat();
            const chip = e.target.closest('.suggestion-chip');
            if (chip) {
                trackEvent('chip_click', { label: chip.textContent, prompt: chip.dataset.prompt, action: chip.dataset.action || 'suggestion' });
                if (isWaiting) return;
                cancelPendingChipSend();
                pendingChipTimer = setTimeout(function () {
                    pendingChipTimer = null;
                    sendMessage(chip.dataset.prompt, { fromTopic: true });
                }, 110);
                return;
            }
            const ctaBtn = e.target.closest('.chatbot-cta-btn');
            if (ctaBtn) {
                trackEvent('cta_click', { cta: ctaBtn.dataset.cta, href: ctaBtn.getAttribute('href') });
            }
        });

        window.addEventListener('online', function () { setOfflineState(false); });
        window.addEventListener('offline', function () { setOfflineState(true); });
        window.addEventListener('pagehide', flushPersistedState);
        window.addEventListener('beforeunload', flushPersistedState);
    }

    // ---------------------------------------------------------------
    // Open / close
    // ---------------------------------------------------------------
    function toggleChat() {
        const copy = getWidgetCopy();
        isChatOpen = !isChatOpen;
        toggleBtn.setAttribute('aria-expanded', String(isChatOpen));
        const toggleLabel = widgetRoot.getElementById('chatbot-toggle-label');
        if (toggleLabel) toggleLabel.textContent = isChatOpen ? copy.closeChat : copy.openChat;

        if (isChatOpen) {
            clearUnreadMessages();
            if (closeAnimationTimeoutId !== null) {
                clearTimeout(closeAnimationTimeoutId);
                closeAnimationTimeoutId = null;
            }
            loadMarkdownLibs().then(() => {
                if (!formatRestored) return;
                formatRestored();
                formatRestored = null;
                if (!messages.hidden) scrollToBottom();
            });
            startApiHealthMonitor();
            lastFocusedBeforeOpen = toggleBtn;
            toggleBtn.classList.add('hidden');
            trackEvent('chat_open');
            windowEl.classList.remove('hidden');
            windowEl.classList.add('flex');
            windowEl.classList.add('opacity-0');
            requestAnimationFrame(function () {
                windowEl.classList.remove('opacity-0', 'scale-95');
                windowEl.classList.add('opacity-100', 'scale-100');
                if (hasInteracted && !messages.hidden) scrollToBottom();
            });
            windowEl.inert = false;
            fitViewport();
            if (coarsePointer() || input.disabled) windowEl.focus({ preventScroll: true });
            else input.focus({ preventScroll: true });
            refreshIcons();
        } else {
            trackEvent('chat_close');
            cancelPendingChipSend();
            stopApiHealthMonitor();
            toggleBtn.classList.remove('hidden');
            windowEl.classList.remove('opacity-100', 'scale-100');
            windowEl.classList.add('opacity-0', 'scale-95');
            windowEl.inert = true;
            windowEl.parentElement.style.removeProperty('--jr-keyboard');
            closeAnimationTimeoutId = setTimeout(function () {
                windowEl.classList.add('hidden');
                windowEl.classList.remove('flex');
                closeAnimationTimeoutId = null;
            }, prefersReducedMotion() ? 0 : 180);
            if (lastFocusedBeforeOpen && lastFocusedBeforeOpen.focus) lastFocusedBeforeOpen.focus();
        }
    }

    // ---------------------------------------------------------------
    // Sending messages
    // ---------------------------------------------------------------
    function waitForTypingBeat(startedAt) {
        const remaining = CONFIG.TYPING_DELAY_MS - (Date.now() - startedAt);
        return remaining > 0
            ? new Promise(function (resolve) { setTimeout(resolve, remaining); })
            : Promise.resolve();
    }

    async function sendMessage(rawText, options) {
        options = options || {};
        const copy = getWidgetCopy();
        const text = (rawText || '').trim();
        if (!text || isWaiting || text.length > CONFIG.MAX_MESSAGE_LENGTH) return;

        const localEvidenceReply = getLocalEvidenceReply(text, copy);

        if (!navigator.onLine && !localEvidenceReply) {
            hasInteracted = true;
            showTopics(false);
            renderAssistantBubble(copy.offlineError, { isError: true, retryText: text });
            return;
        }

        hasInteracted = true;
        showTopics(false);
        if (!options.fromTopic) {
            input.value = '';
            autoGrowInput();
            updateCharCounter();
        } else {
            windowEl.focus({ preventScroll: true });
        }

        if (!options.reuseVisibleUserBubble) renderUserBubble(text);
        history.push({ role: 'user', content: text });
        persistState();

        if (localEvidenceReply) {
            isWaiting = true;
            setBusyUI(true, false);
            try {
                showTyping();
                await Promise.all([loadMarkdownLibs(), waitForTypingBeat(Date.now())]);
                hideTyping();
                history.push({ role: 'assistant', content: localEvidenceReply });
                persistState();
                await renderAssistantBubble(localEvidenceReply, { latest: false });
                notifyUnreadMessage();
                checkAndTriggerCta();
            } finally {
                isWaiting = false;
                setBusyUI(false);
            }
            return;
        }

        isWaiting = true;
        manualCancel = false;
        setBusyUI(true);
        showTyping();
        const typingStartedAt = Date.now();

        const controller = new AbortController();
        currentController = controller;
        const timeoutId = setTimeout(function () { controller.abort(); }, CONFIG.REQUEST_TIMEOUT_MS);
        const markdownReady = loadMarkdownLibs();
        let awaitingVerification = false;

        try {
            awaitingVerification = true;
            const turnstileToken = await getTurnstileToken(controller.signal);
            awaitingVerification = false;
            const res = await fetch(CONFIG.API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    messages: history.slice(-CONFIG.MAX_HISTORY_SENT),
                    pageId: getChatbotPageId(),
                    contextUrl: window.location.href,
                    lang: getClientLang(),
                    'cf-turnstile-response': turnstileToken
                }),
                signal: controller.signal
            });

            await markdownReady;
            await waitForTypingBeat(typingStartedAt);
            hideTyping();

            if (!res.ok) {
                const err = await res.json().catch(function () { return {}; });
                const code = err.error && typeof err.error === 'object' ? err.error.code : err.code;
                let msg = copy.unexpected;
                if (res.status === 429) {
                    if (code === 'BUDGET_EXCEEDED') msg = copy.dailyLimit;
                    else if (code === 'RATE_LIMIT_EXCEEDED') msg = copy.rateLimit;
                    else msg = copy.tooManyRequests;
                } else if (code && code.startsWith('CAPTCHA_')) {
                    msg = copy.verificationError;
                } else if (code === 'CHAT_BUSY') {
                    msg = copy.chatBusy;
                } else if (res.status === 503) {
                    msg = copy.providerOverloaded;
                } else if (err.error) {
                    msg = typeof err.error === 'object' ? (err.error.message || JSON.stringify(err.error)) : err.error;
                }
                renderAssistantBubble(msg, { isError: true, retryText: text });
                notifyUnreadMessage();
                history.pop();
                persistState();
            } else {
                const data = await res.json();
                if (data && data.reply) {
                    history.push({ role: 'assistant', content: data.reply });
                    persistState();
                    await renderAssistantBubble(data.reply, { animate: true, latest: true, metadata: data });
                    notifyUnreadMessage();
                    checkAndTriggerCta();
                } else {
                    throw new Error('Invalid response');
                }
            }
        } catch (err) {
            hideTyping();
            if (err.name === 'AbortError') {
                const msg = manualCancel ? copy.cancelled : awaitingVerification ? copy.verificationError : copy.timeout;
                renderAssistantBubble(msg, { isError: true, retryText: text });
                notifyUnreadMessage();
            } else if (awaitingVerification) {
                renderAssistantBubble(copy.verificationError, { isError: true, retryText: text });
                notifyUnreadMessage();
            } else {
                console.error('Chat API Error:', err);
                renderAssistantBubble(copy.networkError, { isError: true, retryText: text });
                notifyUnreadMessage();
            }
            history.pop();
            persistState();
        } finally {
            clearTimeout(timeoutId);
            currentController = null;
            isWaiting = false;
            setBusyUI(false);
            if (isChatOpen && !coarsePointer() && widgetRoot.activeElement === document.body) input.focus();
        }
    }

    function loadTurnstileScript() {
        if (window.turnstile) return Promise.resolve(window.turnstile);
        if (turnstileScriptPromise) return turnstileScriptPromise;
        turnstileScriptPromise = new Promise(function (resolve, reject) {
            const script = document.createElement('script');
            const timeout = setTimeout(function () { reject(new Error('Turnstile could not load')); }, 10000);
            script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
            script.async = true;
            script.onload = function () {
                clearTimeout(timeout);
                if (window.turnstile) resolve(window.turnstile);
                else reject(new Error('Turnstile is unavailable'));
            };
            script.onerror = function () {
                clearTimeout(timeout);
                reject(new Error('Turnstile could not load'));
            };
            document.head.appendChild(script);
        }).catch(function (error) {
            turnstileScriptPromise = null;
            throw error;
        });
        return turnstileScriptPromise;
    }

    async function getTurnstileToken(signal) {
        if (!CONFIG.TURNSTILE_SITE_KEY) throw new Error('Turnstile sitekey is missing');
        const turnstile = await loadTurnstileScript();
        if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
        const container = widgetRoot.getElementById('chatbot-turnstile');
        if (!container) throw new Error('Turnstile container is missing');

        return new Promise(function (resolve, reject) {
            let widgetId;
            let settled = false;
            function finish(error, token) {
                if (settled) return;
                settled = true;
                signal.removeEventListener('abort', onAbort);
                if (widgetId !== undefined) turnstile.remove(widgetId);
                if (error) reject(error);
                else resolve(token);
            }
            function onAbort() { finish(new DOMException('Cancelled', 'AbortError')); }
            signal.addEventListener('abort', onAbort, { once: true });
            try {
                widgetId = turnstile.render(container, {
                    sitekey: CONFIG.TURNSTILE_SITE_KEY,
                    action: 'portfolio_chat',
                    execution: 'execute',
                    appearance: 'interaction-only',
                    theme: 'dark',
                    callback: function (token) { finish(null, token); },
                    'error-callback': function () { finish(new Error('Turnstile verification failed')); }
                });
                turnstile.execute(widgetId);
            } catch (error) {
                finish(error);
            }
        });
    }

    function trapFocus(e) {
        const focusable = Array.prototype.slice.call(windowEl.querySelectorAll(
            'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )).filter(function (element) {
            return element.offsetParent !== null;
        });
        if (!focusable.length) {
            e.preventDefault();
            return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && (widgetRoot.activeElement === first || !windowEl.contains(widgetRoot.activeElement))) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && (widgetRoot.activeElement === last || !windowEl.contains(widgetRoot.activeElement))) {
            e.preventDefault();
            first.focus();
        }
    }

    function setConnectionStatus(state) {
        connectionState = state;
        const copy = getWidgetCopy();
        const status = state === 'online' ? copy.online
            : state === 'api-unreachable' ? copy.apiUnavailable
                : copy.offline;
        const live = state === 'online';
        statusText.textContent = isWaiting ? copy.typing : state === 'checking' ? copy.checking : status;
        statusDot.dataset.state = state;
        const topics = topicCopy();
        if (greeting.dataset.page !== topics.pageKey) {
            greeting.outerHTML = greetingBlockHTML();
            greeting = widgetRoot.getElementById('chatbot-greeting');
            greeting.hidden = !messages.hidden;
            refreshIcons();
        }
        const hint = greeting.querySelector('p');
        hint.hidden = !live && state !== 'checking';
        if (!hint.hidden) hint.textContent = copy.hint;
    }

    function startApiHealthMonitor() {
        stopApiHealthMonitor();
        setConnectionStatus('checking');
        checkApiHealth();
        apiHealthTimer = setInterval(checkApiHealth, CONFIG.API_HEALTH_INTERVAL_MS);
    }

    function stopApiHealthMonitor() {
        if (apiHealthTimer !== null) {
            clearInterval(apiHealthTimer);
            apiHealthTimer = null;
        }
        if (apiHealthController) {
            apiHealthController.abort();
            apiHealthController = null;
        }
    }

    async function checkApiHealth() {
        if (!navigator.onLine) {
            setConnectionStatus('browser-offline');
            return;
        }

        if (apiHealthController) apiHealthController.abort();
        const controller = new AbortController();
        apiHealthController = controller;
        const timeoutId = setTimeout(function () { controller.abort(); }, CONFIG.API_HEALTH_TIMEOUT_MS);

        try {
            const response = await fetch(CONFIG.API_HEALTH_URL, {
                method: 'GET',
                cache: 'no-store',
                signal: controller.signal
            });
            if (!response.ok) throw new Error('Health check failed with status ' + response.status);
            if (apiHealthController === controller) setConnectionStatus('online');
        } catch (error) {
            if (apiHealthController !== controller) return;
            setConnectionStatus(navigator.onLine ? 'api-unreachable' : 'browser-offline');
        } finally {
            clearTimeout(timeoutId);
            if (apiHealthController === controller) apiHealthController = null;
        }
    }

    function updateSendButton() {
        sendBtn.disabled = isWaiting || input.disabled || !input.value.trim();
    }

    function setBusyUI(busy, cancellable = true) {
        sendBtn.classList.toggle('hidden', busy && cancellable);
        stopBtn.classList.toggle('hidden', !busy || !cancellable);
        clearBtn.disabled = topicsBtn.disabled = busy;
        updateSendButton();
        messages.setAttribute('aria-busy', String(busy));
        setConnectionStatus(connectionState);
    }

    function checkAndTriggerCta() {
        if (hasShownCtaCard) return;
        const assistantTurnCount = history.filter(function (t) { return t.role === 'assistant'; }).length;
        if (assistantTurnCount >= CONFIG.CTA_TRIGGER_TURN) {
            renderCtaCard();
        }
    }

    function renderCtaCard() {
        if (hasShownCtaCard) return;
        hasShownCtaCard = true;
        const copy = getWidgetCopy();
        const project = getCtaProject(copy);

        const outer = document.createElement('div');
        outer.className = 'self-start max-w-[90%] chat-msg-animate chatbot-cta-card';
        const row = document.createElement('div');
        row.className = 'flex items-start gap-3';
        row.innerHTML = avatarHTML();

        const inner = document.createElement('div');
        inner.className = 'inline-block p-4 rounded-2xl rounded-tl-sm bg-gradient-to-br from-cyan-950/40 to-black/80 border border-cyan-500/30 text-slate-200 shadow-md';
        inner.innerHTML = '<p class="text-[12.5px] font-medium text-cyan-300 m-0 mb-1">' + copy.interested + '</p>'
            + '<p class="text-[11.5px] text-slate-400 m-0 mb-3">' + copy.ctaDescription + '</p>'
            + '<div class="flex flex-wrap gap-2">'
            + '<a href="mailto:nasrollahrafi@gmail.com" class="chatbot-cta-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/30 transition-colors" data-cta="email"><i data-lucide="mail" class="w-3.5 h-3.5"></i> ' + copy.emailRafi + '</a>'
            + '<a href="https://www.linkedin.com/in/nasrallah-rafi-4834862a2" target="_blank" rel="noopener" class="chatbot-cta-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[11px] font-medium text-slate-300 hover:bg-white/10 transition-colors" data-cta="linkedin"><i data-lucide="linkedin" class="w-3.5 h-3.5"></i> ' + copy.viewLinkedIn + '</a>'
            + '<a href="' + new URL(project.href, siteRoot).href + '" class="chatbot-cta-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[11px] font-medium text-slate-300 hover:bg-white/10 transition-colors" data-cta="project"><i data-lucide="arrow-up-right" class="w-3.5 h-3.5"></i> ' + copy.exploreProject + '</a>'
            + '</div>';

        row.appendChild(inner);
        outer.appendChild(row);
        outer.appendChild(timestampEl('pl-10'));
        appendToLog(outer);
        trackEvent('cta_shown', { trigger: 'turn_count' });
    }

    function getCtaProject(copy) {
        if (copy.pageKey === 'bms') {
            return { href: copy.lang === 'fr' ? 'internship-smcv-fr.html' : 'internship-smcv.html' };
        }
        if (copy.pageKey === 'internship') {
            return { href: copy.lang === 'fr' ? 'project-smart-bms-fr.html' : 'project-smart-bms.html' };
        }
        return { href: copy.lang === 'fr' ? 'project-smart-bms-fr.html' : 'project-smart-bms.html' };
    }

    function clearConversation() {
        if (isWaiting) return;
        cancelPendingChipSend();
        history = [];
        clearPersistedState();
        hasInteracted = false;
        hasShownCtaCard = false;
        messages.replaceChildren();
        showTopics(true);
        windowEl.focus({ preventScroll: true });
        refreshIcons();
        scrollFab.classList.add('hidden');
    }

    function showTopics(open) {
        greeting.hidden = !open;
        messages.hidden = open;
        clearBtn.hidden = topicsBtn.hidden = !hasInteracted;
        topicsBtn.setAttribute('aria-expanded', String(open));
        const copy = getWidgetCopy();
        topicsBtn.querySelector('span').textContent = open ? copy.back : copy.topics;
        scrollFab.classList.add('hidden');
        if (open) greeting.scrollTop = 0;
    }

    // ---------------------------------------------------------------
    // Rendering messages
    // ---------------------------------------------------------------
    function renderUserBubble(text) {
        const outer = document.createElement('div');
        outer.className = 'jr-user chat-msg-animate';
        const inner = document.createElement('div');
        inner.className = 'inline-block px-5 py-4 rounded-2xl rounded-tr-sm bg-gradient-to-br from-zinc-800 to-zinc-900 border border-white/5 text-slate-200 shadow-sm leading-relaxed';
        inner.textContent = text;
        outer.appendChild(inner);
        outer.appendChild(timestampEl('text-right pr-1'));
        appendToLog(outer, true);
    }

    // Renders an assistant or error/system bubble. Returns a Promise
    // that resolves once any typewriter animation has finished.
    function renderAssistantBubble(text, opts) {
        opts = opts || {};
        const isError = !!opts.isError;
        if (!isRestoring) removeStaleRegenerateButtons();

        const outer = document.createElement('div');
        outer.className = 'self-start max-w-[90%] chat-msg-animate chatbot-ai-row';

        const row = document.createElement('div');
        row.className = 'flex items-start gap-3';
        row.innerHTML = avatarHTML();

        const inner = document.createElement('div');
        inner.className = 'inline-block px-5 py-4 rounded-2xl rounded-tl-sm chat-markdown shadow-sm leading-relaxed';
        inner.classList.add(...(isError
            ? ['bg-red-950/40', 'border', 'border-red-500/30', 'text-red-100']
            : ['bg-black/50', 'border', 'border-white/5', 'text-slate-300']));
        row.appendChild(inner);
        outer.appendChild(row);
        outer.appendChild(timestampEl('pl-10'));

        if (isError) {
            outer.classList.add('jr-error');
            trackEvent('error_occurred', { message: text });
            inner.textContent = text;
            const emailFallback = document.createElement('div');
            emailFallback.className = 'mt-2 pt-2 border-t border-red-500/20 text-[11.5px] text-red-200';
            const copy = getWidgetCopy();
            emailFallback.innerHTML = copy.errorFallback + ' <a href="mailto:nasrollahrafi@gmail.com" class="chatbot-cta-btn underline hover:text-white font-medium" data-cta="error_fallback_email">nasrollahrafi@gmail.com</a>';
            inner.appendChild(emailFallback);

            if (opts.retryText) {
                const retryBtn = document.createElement('button');
                retryBtn.type = 'button';
                retryBtn.className = 'chatbot-retry-btn mt-2 block text-[11px] font-medium text-red-300 hover:text-red-200 underline underline-offset-2';
                retryBtn.textContent = copy.tryAgain;
                retryBtn.addEventListener('click', function () { sendMessage(opts.retryText); });
                inner.appendChild(retryBtn);
            }
            appendToLog(outer, true);
            if (!isRestoring) refreshIcons();
            return Promise.resolve();
        }

        const shouldStick = isNearBottom();
        messages.appendChild(outer);

        if (opts.animate && text.length < 330 && !text.includes('](')) {
            return revealText(inner, text, shouldStick).then(function () {
                attachMessageActions(row, text, !!opts.latest);
                renderResponseLinks(outer, opts.metadata);
                revealReply(outer, shouldStick);
                if (!isRestoring) refreshIcons();
                announce(text);
            });
        }

        renderMarkdownInto(inner, text);
        if (!isRestoring) announce(text);
        attachMessageActions(row, text, !!opts.latest);
        renderResponseLinks(outer, opts.metadata);
        revealReply(outer, shouldStick);
        if (!isRestoring) refreshIcons();
        return Promise.resolve();
    }

    function revealReply(outer, shouldStick) {
        if (!shouldStick || isRestoring || messages.hidden) return;
        // For a long reply, show its first paragraph and let the visitor read down.
        const top = messages.scrollTop + outer.getBoundingClientRect().top - messages.getBoundingClientRect().top - 12;
        messages.scrollTo({ top, behavior: 'instant' });
        scrollFab.classList.toggle('hidden', isNearBottom());
    }

    function appendToLog(el, skipIconRefresh) {
        const shouldStick = isNearBottom();
        messages.appendChild(el);
        if (!isRestoring && !skipIconRefresh) refreshIcons();
        if (!isRestoring && shouldStick) requestScrollToBottom(true);
    }

    function renderMarkdownInto(el, text) {
        if (typeof marked !== 'undefined' && typeof DOMPurify !== 'undefined') {
            try {
                el.innerHTML = DOMPurify.sanitize(marked.parse(text));
                el.querySelectorAll('a[href]').forEach(link => {
                    const path = link.getAttribute('href');
                    if (/^#[\w-]+$/.test(path)) {
                        let page;
                        if (['#experience', '#work-experience', '#projects', '#skills', '#academic-background'].includes(path)) page = 'index';
                        if (['#section-1', '#section-2', '#press'].includes(path)) page = 'internship-smcv';
                        if (['#hardware', '#problem-statement', '#engineering-workflow', '#validation'].includes(path)) page = 'project-smart-bms';
                        if (page) link.href = new URL(page + (getClientLang() === 'fr' ? '-fr' : '') + '.html' + path, siteRoot).href;
                    } else if (/^[\w-]+\.html(?:[?#]|$)/.test(path)) link.href = new URL(path, siteRoot).href;
                });
                attachCodeBlockCopy(el);
            } catch (error) {
                console.warn('[chatbot] Markdown rendering failed; using plain text:', error);
                el.textContent = text;
            }
        } else {
            el.textContent = text;
        }
    }

    function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text)
                .then(function () { return true; })
                .catch(function () { return fallbackCopyText(text); });
        }
        return fallbackCopyText(text);
    }

    function fallbackCopyText(text) {
        return new Promise(function (resolve) {
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.setAttribute('readonly', '');
            textarea.style.position = 'fixed';
            textarea.style.opacity = '0';
            textarea.style.pointerEvents = 'none';
            document.body.appendChild(textarea);
            textarea.focus();
            textarea.select();
            textarea.setSelectionRange(0, textarea.value.length);
            let copied = false;
            try { copied = document.execCommand('copy'); } catch (error) { copied = false; }
            textarea.remove();
            resolve(copied);
        });
    }

    function showCopyFailure(button) {
        const copy = getWidgetCopy();
        const parent = button.parentElement || button;
        const previous = parent.querySelector('.chatbot-copy-failure');
        if (previous) previous.remove();
        const notice = document.createElement('span');
        notice.className = 'chatbot-copy-failure text-[10px] text-red-300';
        notice.textContent = copy.copyFailed;
        parent.appendChild(notice);
        setTimeout(function () { notice.remove(); }, 3000);
    }

    function attachCodeBlockCopy(container) {
        const pres = container.querySelectorAll('pre');
        Array.prototype.forEach.call(pres, function (pre) {
            if (pre.querySelector('.code-copy-btn')) return;
            pre.style.position = 'relative';
            const copyBtn = document.createElement('button');
            copyBtn.type = 'button';
            copyBtn.className = 'code-copy-btn absolute top-2 right-2 px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-300 text-[10px] font-mono transition-opacity';
            const copy = getWidgetCopy();
            copyBtn.textContent = copy.copyCode;
            copyBtn.addEventListener('click', function () {
                const code = pre.querySelector('code') ? pre.querySelector('code').textContent : pre.textContent;
                copyText(code).then(function (copied) {
                    if (!copied) {
                        showCopyFailure(copyBtn);
                        return;
                    }
                    copyBtn.textContent = copy.copied;
                    setTimeout(function () { copyBtn.textContent = copy.copyCode; }, 1500);
                });
            });
            pre.appendChild(copyBtn);
        });
    }

    function getClientLang() {
        const htmlLang = document.documentElement.lang || '';
        if (htmlLang.toLowerCase().startsWith('fr') || window.location.pathname.includes('-fr.html')) {
            return 'fr';
        }
        return 'en';
    }

    function coarsePointer() {
        return window.matchMedia('(pointer: coarse)').matches;
    }

    function fitViewport() {
        const vv = window.visualViewport;
        if (!vv || !isChatOpen) return;
        windowEl.style.setProperty('--jr-viewport', vv.height + 'px');
        windowEl.parentElement.style.setProperty('--jr-keyboard', Math.max(0, window.innerHeight - vv.height - vv.offsetTop) + 'px');
    }

    function setupVisualViewport() {
        if (!window.visualViewport) return;
        window.visualViewport.addEventListener('resize', fitViewport);
        window.visualViewport.addEventListener('scroll', fitViewport);
    }

    // Lightweight client-side "typewriter" reveal. Plain text is
    // streamed in progressively, then swapped for sanitized Markdown
    // once complete — this avoids ever rendering half-formed HTML.
    function revealText(el, fullText, shouldStick) {
        if (prefersReducedMotion() || fullText.length < 2) {
            renderMarkdownInto(el, fullText);
            return Promise.resolve();
        }
        return new Promise(function (resolve) {
            const cursor = document.createElement('span');
            cursor.className = 'chatbot-typewriter-cursor';
            cursor.setAttribute('aria-hidden', 'true');
            cursor.textContent = '▍';
            const characters = Array.from(fullText);
            const rawDelays = characters.map(function (character) {
                if (/[,.!?;:]/.test(character)) return 72;
                if (character === ' ') return 9;
                return 18;
            });
            const targetTotal = Math.min(CONFIG.TYPEWRITER_MAX_MS, 220 + fullText.length * 3.2);
            const delayScale = targetTotal / Math.max(rawDelays.reduce(function (sum, delay) { return sum + delay; }, 0), 1);
            const cumulativeDelays = [];
            let cumulative = 0;
            rawDelays.forEach(function (delay) {
                cumulative += delay * delayScale;
                cumulativeDelays.push(cumulative);
            });
            let skipped = false;
            let index = 0;
            const start = performance.now();
            function skip() { skipped = true; }
            el.addEventListener('click', skip, { once: true });

            function paint() {
                el.textContent = characters.slice(0, index).join('');
                el.appendChild(cursor);
                if (shouldStick) requestScrollToBottom(true);
            }

            function tick(now) {
                if (skipped) {
                    index = fullText.length;
                } else {
                    const elapsed = now - start;
                    while (index < cumulativeDelays.length && cumulativeDelays[index] <= elapsed) index += 1;
                }
                paint();
                if (index < characters.length) {
                    requestAnimationFrame(tick);
                } else {
                    el.removeEventListener('click', skip);
                    cursor.remove();
                    renderMarkdownInto(el, fullText);
                    resolve();
                }
            }
            paint();
            requestAnimationFrame(tick);
        });
    }

    function attachMessageActions(row, rawText, isLatest) {
        Array.prototype.forEach.call(row.parentElement.children, function (child) {
            if (child.classList && child.classList.contains('chatbot-msg-actions')) child.remove();
        });

        const bar = document.createElement('div');
        bar.className = 'chatbot-msg-actions flex items-center gap-2 mt-1 ml-8';

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'chatbot-msg-action-btn inline-flex items-center gap-1 text-[10.5px] text-slate-500 hover:text-cyan-300 transition-colors';
        const copy = getWidgetCopy();
        copyBtn.innerHTML = '<i data-lucide="copy" class="w-3 h-3" aria-hidden="true"></i><span>' + copy.copy + '</span>';
        copyBtn.addEventListener('click', function () {
            copyText(rawText).then(function (copied) {
                if (!copied) {
                    showCopyFailure(copyBtn);
                    return;
                }
                const label = copyBtn.querySelector('span');
                const original = label.textContent;
                label.textContent = copy.copied;
                setTimeout(function () { label.textContent = original; }, 1500);
            });
        });
        bar.appendChild(copyBtn);

        if (isLatest && !Object.values(LOCAL_EVIDENCE_REPLIES).some(group => Object.values(group).some(lang => Object.values(lang).includes(rawText)))) {
            const regenBtn = document.createElement('button');
            regenBtn.type = 'button';
            regenBtn.dataset.regenerate = 'true';
            regenBtn.className = 'chatbot-msg-action-btn inline-flex items-center gap-1 text-[10.5px] text-slate-500 hover:text-cyan-300 transition-colors';
            regenBtn.innerHTML = '<i data-lucide="refresh-cw" class="w-3 h-3" aria-hidden="true"></i><span>' + copy.regenerate + '</span>';
            regenBtn.addEventListener('click', function () { regenerateLast(); });
            bar.appendChild(regenBtn);
        }

        row.parentElement.appendChild(bar);
    }

    function renderResponseLinks(outer, metadata) {
        if (!metadata) return;
        var groups = [
            { key: 'evidence', title: getClientLang() === 'fr' ? 'Preuves' : 'Evidence', className: 'chatbot-evidence-link' },
            { key: 'actions', title: getClientLang() === 'fr' ? 'Prochaine étape' : 'Next step', className: 'chatbot-action-link' },
            { key: 'relatedTopics', title: getClientLang() === 'fr' ? 'Explorer ensuite' : 'Explore next', className: 'chatbot-related-link' }
        ];
        groups.forEach(function (group) {
            var items = Array.isArray(metadata[group.key]) ? metadata[group.key] : [];
            if (!items.length) return;
            var section = document.createElement('div');
            section.className = 'chatbot-response-links mt-3 pt-2 border-t border-white/10';
            var heading = document.createElement('div');
            heading.className = 'text-[10px] uppercase tracking-[0.16em] text-slate-500 mb-1.5';
            heading.textContent = group.title;
            section.appendChild(heading);
            var row = document.createElement('div');
            row.className = 'flex flex-wrap gap-1.5';
            items.forEach(function (item) {
                if (!item || !item.label) return;
                var link = document.createElement('a');
                link.className = group.className + ' inline-flex items-center rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-cyan-200 hover:border-cyan-400/50 hover:bg-cyan-400/10 transition-colors';
                link.textContent = item.label;
                if (item.href) { link.href = item.href; link.target = item.href.indexOf('mailto:') === 0 ? '_self' : '_blank'; link.rel = 'noopener'; }
                else { link.href = '#'; link.addEventListener('click', function (event) { event.preventDefault(); }); }
                row.appendChild(link);
            });
            if (row.children.length) { section.appendChild(row); outer.appendChild(section); }
        });
    }

    function removeStaleRegenerateButtons() {
        messages.querySelectorAll('[data-regenerate]').forEach(function (btn) {
            const bar = btn.closest('.chatbot-msg-actions');
            btn.remove();
            if (bar && !bar.querySelector('button')) bar.remove();
        });
    }

    function cancelPendingChipSend() {
        if (pendingChipTimer !== null) {
            clearTimeout(pendingChipTimer);
            pendingChipTimer = null;
        }
    }

    function regenerateLast() {
        if (isWaiting) return;
        // Find the last user turn so we can resend the same request.
        for (let i = history.length - 1; i >= 0; i--) {
            if (history[i].role === 'user') {
                // Remove the previous assistant turn and its visible bubble.
                if (history[history.length - 1].role === 'assistant') history.pop();
                const assistantBubbles = messages.querySelectorAll('.chatbot-ai-row');
                const previousAssistantBubble = assistantBubbles[assistantBubbles.length - 1];
                if (previousAssistantBubble) previousAssistantBubble.remove();
                removeStaleRegenerateButtons();
                persistState();
                sendMessage(history.pop().content, { reuseVisibleUserBubble: true });
                return;
            }
        }
    }

    function showTyping() {
        const el = document.createElement('div');
        el.id = 'chatbot-typing-indicator';
        el.className = 'self-start max-w-[85%] chat-msg-animate flex items-start gap-3';
        el.innerHTML = avatarHTML();
        const dots = document.createElement('div');
        dots.className = 'inline-flex items-center gap-1.5 px-4 py-4 rounded-2xl rounded-tl-sm bg-black/50 border border-white/5 h-11 shadow-sm';
        for (let i = 0; i < 3; i++) {
            const d = document.createElement('div');
            d.className = 'w-1.5 h-1.5 bg-cyan-500/50 rounded-full typing-dot';
            d.style.animationDelay = (i * 0.15) + 's';
            dots.appendChild(d);
        }
        el.appendChild(dots);
        appendToLog(el);
    }

    function hideTyping() {
        const el = widgetRoot.getElementById('chatbot-typing-indicator');
        if (el) el.remove();
    }

    function timestampEl(extraClass) {
        const span = document.createElement('span');
        span.className = 'block text-[10px] text-slate-600 mt-1 ' + extraClass;
        span.textContent = formatTime(new Date());
        return span;
    }

    function formatTime(date) {
        try {
            return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        } catch (e) {
            return '';
        }
    }

    // ---------------------------------------------------------------
    // Scroll helpers
    // ---------------------------------------------------------------
    function isNearBottom() {
        return messages.scrollHeight - messages.scrollTop - messages.clientHeight < 80;
    }

    function scrollToBottom(smooth) {
        if (smooth && !prefersReducedMotion()) {
            messages.scrollTo({ top: messages.scrollHeight, behavior: 'smooth' });
        } else {
            messages.scrollTop = messages.scrollHeight;
        }
        scrollFab.classList.add('hidden');
    }

    function requestScrollToBottom(smooth) {
        pendingSmoothScroll = pendingSmoothScroll || !!smooth;
        if (scrollFrame !== null) return;
        scrollFrame = requestAnimationFrame(function () {
            const shouldSmooth = pendingSmoothScroll;
            scrollFrame = null;
            pendingSmoothScroll = false;
            scrollToBottom(shouldSmooth);
        });
    }

    // ---------------------------------------------------------------
    // Input helpers
    // ---------------------------------------------------------------
    function autoGrowInput() {
        input.style.height = 'auto';
        const atCap = input.scrollHeight > Math.min(CONFIG.MAX_TEXTAREA_PX, windowEl.clientHeight * .25);
        input.style.height = Math.min(input.scrollHeight, CONFIG.MAX_TEXTAREA_PX) + 'px';
        // Only show a scrollbar once content genuinely exceeds the cap —
        // otherwise rows="1" plus padding can make the box report 1-2px
        // of "overflow" with nothing actually hidden, showing a phantom
        // scrollbar (styled by the page's global 10px cyan scrollbar CSS).
        input.style.overflowY = atCap ? 'auto' : 'hidden';
    }

    function updateCharCounter() {
        updateSendButton();
        const len = input.value.length;
        const threshold = CONFIG.MAX_MESSAGE_LENGTH * 0.8;
        if (len >= threshold) {
            charCounter.textContent = len + ' / ' + CONFIG.MAX_MESSAGE_LENGTH;
            charCounter.classList.remove('hidden');
            charCounter.classList.toggle('text-red-400', len >= CONFIG.MAX_MESSAGE_LENGTH);
            charCounter.classList.toggle('text-slate-500', len < CONFIG.MAX_MESSAGE_LENGTH);
        } else {
            charCounter.classList.add('hidden');
        }
    }

    function setOfflineState(isOffline) {
        offlineBanner.classList.toggle('hidden', !isOffline);
        input.disabled = isOffline;
        updateSendButton();
        if (isOffline) {
            setConnectionStatus('browser-offline');
        } else if (isChatOpen) {
            checkApiHealth();
        } else {
            setConnectionStatus('online');
        }
    }

    function prefersReducedMotion() {
        return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function announce(text) {
        if (!announcer) return;
        announcer.textContent = '';
        // Re-set on next tick so assistive tech reliably announces repeats.
        setTimeout(function () { announcer.textContent = getWidgetCopy().assistantReplied + text; }, 30);
    }

    function refreshIcons() {
        if (window.lucide && typeof window.lucide.createIcons === 'function') {
            window.lucide.createIcons({ root: widgetRoot });
        }
    }

    // ---------------------------------------------------------------
    // Persistence (localStorage) — conversation survives reloads for
    // a rolling 24h window, namespaced so it won't collide with other
    // scripts on the page.
    // ---------------------------------------------------------------
    function restoreConversation() {
        const saved = loadPersistedState();
        if (!saved || !saved.history.length) return;

        history = saved.history;
        formatRestored = () => {
            if (history !== saved.history) return;
            const bubbles = messages.querySelectorAll('.chatbot-ai-row .chat-markdown');
            saved.history.filter(turn => turn.role === 'assistant').forEach((turn, i) => {
                if (bubbles[i]) renderMarkdownInto(bubbles[i], turn.content);
            });
        };
        hasInteracted = true;
        showTopics(false);

        const lastAssistantIndex = history.reduce(function (latest, turn, index) {
            return turn.role === 'assistant' ? index : latest;
        }, -1);

        isRestoring = true;
        try {
            history.forEach(function (turn, index) {
                if (turn.role === 'user') {
                    renderUserBubble(turn.content);
                } else {
                    renderAssistantBubble(turn.content, { animate: false, latest: index === lastAssistantIndex });
                }
            });
        } finally {
            isRestoring = false;
        }

        refreshIcons();
        scrollToBottom();
    }

    function loadUnreadCount() {
        try {
            const stored = Number.parseInt(localStorage.getItem(CONFIG.UNREAD_STORAGE_KEY) || '0', 10);
            unreadCount = Number.isFinite(stored) ? Math.min(Math.max(stored, 0), CONFIG.MAX_UNREAD_COUNT) : 0;
        } catch (e) {
            unreadCount = 0;
        }
        updateUnreadBadge();
    }

    function saveUnreadCount() {
        try {
            if (unreadCount > 0) localStorage.setItem(CONFIG.UNREAD_STORAGE_KEY, String(unreadCount));
            else localStorage.removeItem(CONFIG.UNREAD_STORAGE_KEY);
        } catch (e) { /* storage unavailable — the in-memory badge still works */ }
    }

    function unreadLabel(count, copy) {
        if (copy.lang === 'fr') return count + (count === 1 ? ' message non lu' : ' messages non lus');
        return count + (count === 1 ? ' unread message' : ' unread messages');
    }

    function updateUnreadBadge() {
        if (!badgeEl || !toggleBtn) return;
        const copy = getWidgetCopy();
        const toggleLabel = widgetRoot.getElementById('chatbot-toggle-label');
        const label = unreadCount > 0 ? copy.openChat + ' (' + unreadLabel(unreadCount, copy) + ')' : copy.openChat;
badgeEl.textContent = String(unreadCount);
        badgeEl.classList.toggle('hidden', unreadCount === 0 || isChatOpen);
        toggleBtn.setAttribute('aria-label', label);
        if (!isChatOpen && toggleLabel) toggleLabel.textContent = label;
    }

    function notifyUnreadMessage() {
        if (isChatOpen) return;
        unreadCount = Math.min(unreadCount + 1, CONFIG.MAX_UNREAD_COUNT);
        saveUnreadCount();
        updateUnreadBadge();
    }

    function clearUnreadMessages() {
        if (unreadCount === 0) {
            updateUnreadBadge();
            return;
        }
        unreadCount = 0;
        saveUnreadCount();
        updateUnreadBadge();
    }

    function loadPersistedState() {
        try {
            const raw = localStorage.getItem(CONFIG.STORAGE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || !Array.isArray(parsed.history) || !parsed.history.every(function (turn) {
                return turn && typeof turn === 'object'
                    && (turn.role === 'user' || turn.role === 'assistant')
                    && typeof turn.content === 'string'
                    && turn.content.length <= CONFIG.MAX_PERSISTED_CONTENT_LENGTH;
            })) {
                localStorage.removeItem(CONFIG.STORAGE_KEY);
                return null;
            }
            const savedAt = Number(parsed.savedAt);
            if (!Number.isFinite(savedAt) || Date.now() - savedAt > CONFIG.STORAGE_TTL_MS) {
                localStorage.removeItem(CONFIG.STORAGE_KEY);
                return null;
            }
            const trimmedHistory = parsed.history.slice(-CONFIG.MAX_PERSISTED_HISTORY);
            if (trimmedHistory.length !== parsed.history.length) {
                localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify({ history: trimmedHistory, savedAt: savedAt }));
            }
            return { history: trimmedHistory, savedAt: savedAt };
        } catch (e) {
            console.warn('[chatbot] Could not restore saved conversation:', e);
            try { localStorage.removeItem(CONFIG.STORAGE_KEY); } catch (removeError) { /* ignore */ }
            return null;
        }
    }

    function persistState() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(function () {
            try {
                localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify({
                    history: history.slice(-CONFIG.MAX_PERSISTED_HISTORY),
                    savedAt: Date.now()
                }));
                saveTimer = null;
            } catch (e) {
                console.warn('[chatbot] Could not save conversation:', e);
            }
        }, 250);
    }

    function flushPersistedState() {
        if (saveTimer !== null) clearTimeout(saveTimer);
        saveTimer = null;
        try {
            localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify({
                history: history.slice(-CONFIG.MAX_PERSISTED_HISTORY),
                savedAt: Date.now()
            }));
        } catch (e) {
            console.warn('[chatbot] Could not flush saved conversation:', e);
        }
    }

    function clearPersistedState() {
        try { localStorage.removeItem(CONFIG.STORAGE_KEY); } catch (e) { /* storage unavailable — ignore */ }
    }
})();
