import {
  IonApp,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonChip,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRouterOutlet,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToast,
  IonToggle,
  IonToolbar
} from '@ionic/angular';

/**
 * Componentes de Ionic que usa la aplicación.
 *
 * Ionic 9 eliminó `IonicModule` y el punto de entrada `/standalone`: los
 * componentes se importan individualmente desde `@ionic/angular`. Este arreglo
 * centraliza la lista para que las páginas solo hagan `imports: [IONIC_COMPONENTS]`
 * y agregar un componente nuevo sea un cambio en un único archivo.
 */
export const IONIC_COMPONENTS = [
  IonApp,
  IonButton,
  IonButtons,
  IonCard,
  IonCardContent,
  IonChip,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonRouterOutlet,
  IonSegment,
  IonSegmentButton,
  IonTitle,
  IonToast,
  IonToggle,
  IonToolbar
] as const;
