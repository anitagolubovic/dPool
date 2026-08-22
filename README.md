pokretanje:
frontend -> npm run frontend
hardhat lokalni node -> npm run node
ukoliko nema deployovanog ugovora: npm run setup:local

npm install

hardhat kompajler za .sol fajlove
npm run compile
rezultat u root artifacts
za svaki ugovor po jedan ABI (frontend cita opis fja, promenljive, argumente)
bajtkod za svaki ugovor
(nema adresa jer jos nije deploy-ovan)

deploy na lokalnu mrezu
npm run deploy:local
Adresa factory-ja na lokalnom cvoru je uvek `0x5FbDB2315678afecb367f032d93F642f64180aa3`

deploy na javnu test mrezu
npm run deploy:sepolia

ABI u frontend

1. Nakon kompajliranja npm run compile, otvoriti root artifacts/contracts, zatim Ballot.json i Factory.json, kopirati ceo niz "abi" za oba ugovora
2. Otvoriti frontend/src/app/contracts/abi.ts
   prekopirati za Factory i Ballot, ali koristiti imena export const FACTORY_ABI i export const BALLOT_ABI
   na kraju niza potrebno je uraditi "as const" (bez toga view gubi tipizaciju)
3. Nakon Factory deploy-a npm run deploy:local
   otvoriti ignition/deployments/chain-31337 i oba fajla deployed_addresses.json i journal.jsonl
   iz ovih fajlova potrebno je iskopirati adresu ugovora na lokanoj mrezi i broj bloka
4. Otvoriti frontend/src/app/contracts/deployed.ts i tu napisati adresu i broj bloka

Lokalna mreza pomocu Hardhat-a, RPC je http://127.0.0.1:8545

Sepolia test mreza, RPC sa Infura-e

Potrebno je promeniti active network na frontendu u config fajlu

Wallet service za Public/Write Client ka metamask-u
dpool service citanje i transakcije

Svaka transakcija se prvo simulira (simulateContract), pa tek onda salje na potpis -->
tako greska iz ugovora stigne pre trosenja gasa
