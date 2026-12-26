# Mobile app

Expo SDK 58 with Expo Router. Runs on Android, iOS and the web.

```bash
npm install
cp .env.example .env       # set EXPO_PUBLIC_API_URL
npm start
npm run typecheck && npm run lint && npm run doctor
```

Push notifications need a development build. Expo Go on Android can't receive them.

| Folder | Contains |
|---|---|
| `app` | Screens. The file path is the route |
| `components/ui` | Design system. Screens use these, not raw colours or fonts |
| `components` | Pieces shared by a few screens |
| `hooks` | `useRoom` and `useRoomData` read from the server, `useAction` changes things |
| `context` | Sign-in, and snackbars and dialogs |
| `lib` | API client, dates, money and design tokens |

## Rules to keep

- Never show made-up data. If a request fails, say so.
- Report success only after the server has saved the change. `useAction` does this.
- Add packages with `npx expo install`, so versions match the SDK.
- Use `useFeedback()` for messages and confirmations. React Native's `Alert` does nothing on the web.
