# Samsung Smart IPTV Player

A Samsung Tizen TV web application for connecting to an Xtream Codes IPTV
provider and browsing Live TV, Films, and Series.

The application is designed for a 1920x1080 landscape screen and uses Samsung
TV remote controls.

## Features

- Xtream Codes API authentication
- Live TV, Films, and Series sections
- Category browsing
- Series episode loading
- Samsung AVPlay stream playback
- On-screen playback controls for Video on Demand
- Remote-control navigation
- Automatic connection using local environment configuration
- Optional credentials through URL parameters
- Disconnect support without closing the application
- Menu hide/show support
- VIAPLAY categories appear before Dutch (`NL`) categories
- Other categories are sorted alphabetically

## Requirements

- Samsung Tizen TV or Tizen Studio
- Samsung Tizen TV profile, API level 4.0 or newer
- A valid Xtream Codes IPTV account
- Internet access on the TV
- PowerShell for generating the local configuration file

## Project files

- `index.html` - application layout and styles
- `main.js` - API requests, navigation, playback, and remote-control logic
- `config.xml` - Tizen widget configuration
- `tizen_web_project.yaml` - Tizen project settings
- `build.ps1` - generates `iptv-config.js` from `.env`
- `.env.example` - template for local IPTV credentials
- `.gitignore` - excludes secrets and generated files
- `icon.png` - application icon

## Configure IPTV credentials

Create a local `.env` file in the project root:

```text
IPTV_SERVER=https://your-provider.example
IPTV_USERNAME=your_username
IPTV_PASSWORD=your_password
```

Do not use the `.env.example` file for real credentials. Copy it and edit the
copy:

```powershell
Copy-Item .env.example .env
notepad .env
```

Generate the JavaScript configuration:

```powershell
.\build.ps1
```

This creates `iptv-config.js`:

```javascript
window.IPTV_CONFIG = {
  server: "https://your-provider.example",
  username: "your_username",
  password: "your_password"
};
```

The `.env` and `iptv-config.js` files are Git-ignored. Never add real credentials
to `main.js`, `index.html`, or commit them in a Tizen package.

## URL credentials

Credentials can also be supplied as URL parameters:

```text
index.html?server=https://provider.example&username=USER&password=PASS
```

URL values take priority over values in `window.IPTV_CONFIG`. If no server
scheme is supplied, the application prefixes the server with `http://`.

Examples:

```text
index.html?server=https://provider.example&username=demo&password=secret
index.html?server=provider.example&username=demo&password=secret
```

URL credentials may appear in browser history and logs. The `.env` method is
preferred for local deployments.

## Run and build

1. Copy `.env.example` to `.env`.
2. Enter the provider server, username, and password.
3. Run `.\build.ps1`.
4. Open `index.html` in Tizen Studio or install the application on a Samsung TV.

When building the project manually, ensure `iptv-config.js` is included next to
`index.html` and `main.js`.

The debug package is written to `Debug/iptv-tv.wgt`. The `Debug/`, `.wgt`,
`.tizen-rds/`, `.env`, and `iptv-config.js` outputs are not tracked by Git.

## User interface

After a successful connection:

- the server, username, password, and Connect button are hidden
- a Disconnect button is shown
- the Live TV, Films, and Series list remains available

After disconnection:

- credentials fields and Connect are shown again
- loaded channels and playback are cleared
- the menu returns to the credential area

Use the Hide Menu button below the connection buttons to hide the menu and
display more of the video playback area.

## Remote-control navigation

| Key | Action |
| --- | --- |
| Up | Move to the previous item or credential control |
| Down | Move to the next item or credential control |
| Left | Go back or move left between controls |
| Right | Move to the next control or open menu navigation |
| Enter | Select, connect, disconnect, or hide the menu |
| Back | Go back to the previous menu level; exit confirmation at the top level |
| Red | Toggle the menu |
| Play/Pause | Toggle playback |
| Rewind | Seek backward 10 seconds for Video on Demand |
| Fast Forward | Seek forward 30 seconds for Video on Demand |
| Channel Up/Down | Move through the item list while it is open |

## API behavior

The app uses the Xtream Codes `/player_api.php` endpoint to request:

- account authentication
- Live TV categories and streams
- Video on Demand categories and streams
- Series categories and series
- Series episode information

Live and movie stream URLs are generated from the configured server and
credentials. Series episode URLs are generated after episode information is
loaded.

## Category ordering

Category names containing `VIAPLAY` are placed first. Category names containing
`NL` are placed second. Remaining categories are sorted alphabetically.

## Tizen configuration

The widget is configured in `config.xml`:

- Name: Geerts IPTV
- Version: 1.0.0
- Profile: `tv-samsung`
- Required Tizen API: 4.0
- Orientation: landscape
- Internet and TV input device privileges enabled

The widget package ID is `IptvTv0001.app` with package name
`IptvTv0001`.

## Security notes

- `.env` must remain on the local build machine.
- `iptv-config.js` contains credentials and must not be committed.
- A `.wgt` package built with `iptv-config.js` contains those credentials.
- Do not publish signed packages containing personal provider credentials.
- Rotate provider credentials if a real password or username is accidentally
  committed or published.

## Git repository

Repository:
<https://github.com/geertberkers/Samsung-Smart-IPTV-Player>
