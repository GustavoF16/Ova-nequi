# Architecture Diagram

These diagrams summarize the main runtime paths and component relationships in OVA Nequi. They are based on the Angular/Ionic source, its hybrid storage services, and the configured Supabase REST integration.

## Application Architecture

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph Client["Cliente"]
        Browser["Navegador web"]
        Android["Aplicacion Android"]
    end
    subgraph Delivery["Entrega web"]
        Nginx["Docker y Nginx"]
    end
    subgraph Presentation["Presentacion Angular e Ionic"]
        Routes["Rutas lazy loaded"]
        Pages["Paginas OVA"]
        Guard["Auth guard"]
        Bridge["Capacitor bridge"]
    end
    subgraph Services["Servicios de aplicacion"]
        Storage["StorageService"]
        Network["NetworkService"]
        Queue["Cola offline"]
        Api["ApiService"]
        Http["HttpClient"]
        Interceptor["Logging interceptor"]
        Logger["LoggingService"]
    end
    subgraph LocalData["Persistencia local"]
        WebStorage[("LocalStorage")]
        SQLite[("SQLite")]
        Secure[("Secure Storage")]
    end
    subgraph Remote["Servicio remoto"]
        Supabase["Supabase REST"]
    end

    Browser -->|"carga la app"| Nginx
    Nginx -->|"sirve archivos web"| Routes
    Android -->|"abre el cliente"| Bridge
    Bridge -->|"integra plugins nativos"| Routes
    Routes -->|"resuelve navegacion"| Pages
    Guard -.->|"protege rutas"| Pages
    Pages -->|"lee y guarda datos"| Storage
    Pages -->|"consulta conectividad"| Network
    Storage -->|"web"| WebStorage
    Storage -->|"nativo funcional"| SQLite
    Storage -->|"valores sensibles nativos"| Secure
    Storage -->|"registra pendientes"| Queue
    Network -->|"al reconectar"| Queue
    Queue -->|"sincroniza pendientes"| Api
    Api -->|"solicitudes REST"| Http
    Http -->|"registra errores HTTP"| Interceptor
    Interceptor -->|"envia eventos"| Logger
    Http -->|"HTTPS"| Supabase
```

### Technology Stack Summary

| Layer | Technology | Version | Purpose |
|---|---|---:|---|
| Presentation | Angular | 20.3.x | Standalone UI, navigation, and lazy-loaded pages |
| Presentation | Ionic Angular | 8.x | Mobile-friendly UI components |
| Native runtime | Capacitor | 8.3.4 | Android bridge and native plugins |
| Application services | TypeScript and RxJS | TypeScript 5.9.x; RxJS 7.8.x | Application state, network signals, and asynchronous flows |
| Remote communication | Angular HttpClient and Supabase REST | Configured by environment | Synchronize surveys, simulations, and certificates |
| Web persistence | Browser LocalStorage | Browser API | Local persistence for web |
| Native persistence | Capacitor SQLite | 8.1.0 | Functional local data on native platforms |
| Native sensitive storage | Capacitor Secure Storage | 8.0.1 | Sensitive local values on native platforms |
| Web delivery | Docker and Nginx | See Dockerfile | Serve the production Angular bundle |

### Data Storage & External Services

The application selects LocalStorage for web and SQLite for native functional data. On native platforms, selected sensitive values use Secure Storage. Activities that cannot be synchronized immediately are kept in a local queue and retried when connectivity returns. `ApiService` sends survey, simulation, and certificate data to the configured Supabase REST endpoint through Angular `HttpClient`; the endpoint and publishable client credentials are supplied by environment configuration and are intentionally not reproduced here.

### Key Architectural Decisions

- Uses standalone Angular components, lazy-loaded routes, and an authentication guard for protected screens.
- Centralizes local persistence and synchronization behavior in `StorageService`, with platform-specific backends.
- Separates the local Jenkins/SonarQube workflow from GitHub Actions; the SonarQube Cloud Free scan is configured for pushes to `main`, but awaits repository variables, a token, and a successful run.

## Component Relationships

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], arrows are -->|"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph cPresentation["Presentacion"]
        cApp["AppComponent"]
        cPages["Paginas lazy loaded"]
        cGuard["Auth guard"]
    end
    subgraph cBusiness["Logica de aplicacion"]
        cStorage["StorageService"]
        cNetwork["NetworkService"]
        cQueue["Cola offline"]
        cApi["ApiService"]
    end
    subgraph cData["Acceso a datos"]
        cWeb["LocalStorage"]
        cSQLite["DatabaseService SQLite"]
        cSecure["Secure Storage"]
    end
    subgraph cInfrastructure["Infraestructura"]
        cHttp["HttpClient"]
        cInterceptor["Logging interceptor"]
        cLogger["LoggingService"]
    end

    cApp -->|"observa estado de red"| cNetwork
    cApp -->|"gestiona sesion"| cStorage
    cPages -->|"lee y persiste"| cStorage
    cPages -->|"consulta conectividad"| cNetwork
    cPages -->|"envia actividad"| cApi
    cGuard -->|"valida sesion"| cStorage
    cStorage -->|"persistencia web"| cWeb
    cStorage -->|"persistencia nativa"| cSQLite
    cStorage -->|"datos sensibles nativos"| cSecure
    cStorage -->|"almacena pendientes"| cQueue
    cNetwork -->|"notifica reconexion"| cQueue
    cQueue -->|"reintenta sincronizacion"| cApi
    cApi -->|"realiza solicitudes"| cHttp
    cHttp -->|"pasa por"| cInterceptor
    cInterceptor -->|"registra errores"| cLogger
```

### Component Inventory

| Component | Layer | Type | Responsibility |
|---|---|---|---|
| `AppComponent` | Presentation | Root standalone component | Observes connectivity, manages global notifications, and coordinates logout |
| Lazy-loaded pages | Presentation | Angular pages | Provide login, learning modules, simulations, surveys, progress, certificates, and settings |
| `authGuard` | Presentation | Route guard | Checks local session state before protected navigation |
| `StorageService` | Business logic | Injectable service | Manages user/session data, platform storage, local activities, and pending synchronization |
| `NetworkService` | Business logic | Injectable service | Publishes browser and Capacitor connectivity changes |
| Offline queue | Business logic | Storage-managed queue | Holds remote-sync operations until connectivity is available |
| `ApiService` | Business logic | Injectable service | Sends surveys, simulations, and certificates to the configured REST API |
| `DatabaseService` | Data access | SQLite adapter | Reads and writes native functional data |
| LocalStorage | Data access | Browser storage | Persists web application data |
| Secure Storage | Data access | Native plugin | Stores selected sensitive values on native platforms |
| `loggingInterceptor` | Infrastructure | HTTP interceptor | Records failed HTTP requests through `LoggingService` |
| `LoggingService` | Infrastructure | Injectable service | Receives structured application and HTTP error events |
