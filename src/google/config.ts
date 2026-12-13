/**
 * The id of the Enerscore app at Google. It is public: Google checks the address of
 * the page, not a secret. The client secret from the Google console is for server
 * apps and must not be in this code.
 */
export const GOOGLE_CLIENT_ID = '622300992552-084umh72d74e6dac9e6hfj3aau46kss4.apps.googleusercontent.com';

/** Access to the Drive files that this app creates, and to no other file. */
export const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
