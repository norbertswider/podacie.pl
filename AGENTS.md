# Zasady pracy w repozytorium `podacie.pl`

1. **Zakaz autonomicznego `git push`:** Agent AI nie ma prawa wykonywać `git push`, tworzyć/usuwać zdalnych gałęzi ani tagów, ani omijać hooków (`--no-verify`) bez **wyraźnego polecenia Norberta Świdra w bieżącej wiadomości**.
2. **Ochrona lokalnych zmian:** Nie używaj destrukcyjnych komend (`git reset --hard`, `git clean -fd`, `git push --force`) bez wyraźnej zgody użytkownika.
3. **Brak sekretów w repozytorium:** To repozytorium jest publiczne (`github.com/norbertswider/podacie.pl`) — nigdy nie zapisuj w nim kluczy API, tokenów PAT ani prywatnych danych.
