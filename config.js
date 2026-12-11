// Configuration de La Kaverne de Jynette
// Configuration du projet Firebase « kaverne-jynette » (cette clé n'est pas secrète : ce sont les règles Firestore qui protègent les données).
// Si firebaseConfig est vidé, le site repasse en « mode démo » (données gardées seulement dans ce navigateur).
export const firebaseConfig = {
  apiKey: "AIzaSyC_7SQecpwkCaE47gbdAzGSbSEcZzByZtI",
  authDomain: "kaverne-jynette.firebaseapp.com",
  projectId: "kaverne-jynette",
  storageBucket: "kaverne-jynette.firebasestorage.app",
  messagingSenderId: "211497351721",
  appId: "1:211497351721:web:324251d2b9b532e21ffa38",
};

// Seules ces adresses peuvent se connecter (les règles Firestore appliquent la même liste).
export const comptesAutorises = [
  "corentin.gueant@gmail.com",
  "jynette.sia@gmail.com",
];
