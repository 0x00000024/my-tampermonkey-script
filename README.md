# my-tampermonkey-script

Personal [Tampermonkey](https://www.tampermonkey.net/) userscripts.

## Install

Install Tampermonkey, turn on **Allow User Scripts** for it in
`chrome://extensions`, then open a script's install link and click
**Install**. Installed scripts update themselves from `main`.

| Script | What it does | Install |
| --- | --- | --- |
| Google | Keeps the results page centred on wide screens | [google.user.js](https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/google/js/google.user.js) |
| Dict.cn | Centres the dictionary content | [dict.cn.user.js](https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/dict.cn/js/dict.cn.user.js) |
| Vocabulary.com | Centres definitions, makes part-of-speech icons unselectable | [vocabulary.com.user.js](https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/vocabulary.com/js/vocabulary.com.user.js) |
| ChatGPT | Fills in and sends `?q=` / `?prompt=` from the URL | [chatgpt.user.js](https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/chatgpt/js/chatgpt.user.js) |
| LinkedIn | Hides recruiting-agency jobs and moves to the next page when none are left | [linkedin.user.js](https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/linkedin/js/linkedin.user.js) |
| Time setting | Adds a timed "Apply" click to `~/Downloads/1.html` | [time-setting.user.js](https://raw.githubusercontent.com/0x00000024/my-tampermonkey-script/main/time-setting/js/time-setting.user.js) |

## Development

See [AGENTS.md](AGENTS.md) for the layout, build and validation steps.
