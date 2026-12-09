import { environment } from '../../environments/environment';

/**
 * Where the app is served. At the site root this is ''; deployed in Tomcat as account-opening.war it is
 * '/account-opening'. The server writes the context path into <base href>, so one build works under any path.
 */
export const APP_PATH = new URL(document.baseURI).pathname.replace(/\/$/, '');

/** Prefix for API calls: the separate dev API server, or the app's own path when the backend serves the frontend. */
export const API_ROOT = environment.apiBase || APP_PATH;

/** Absolute URL of the app root, for return and redirect URLs handed to providers (e-Sign, DigiLocker). */
export const APP_URL = location.origin + APP_PATH;
