# vendor/

O Ableton Extensions SDK **não é publicado no npm** — ele é distribuído como
tarballs dentro do download oficial (`extensions-sdk-<versão>.zip`, disponível em
https://www.ableton.com/en/live/extensions para usuários do Live 12 Suite Beta).

Copie para esta pasta:

```
vendor/ableton-extensions-sdk-1.0.0-beta.0.tgz
vendor/ableton-extensions-cli-1.0.0-beta.0.tgz
```

e rode:

```sh
npm run setup:sdk
```

Depois disso, **remova o shim de tipos** `src/types/ableton-extensions-sdk.d.ts`
(ele existe apenas para permitir typecheck e testes sem o tarball proprietário).
