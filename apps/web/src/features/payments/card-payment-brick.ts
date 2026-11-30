import type { CheckoutConfiguration, CheckoutPaymentInput } from "./checkout.service";

interface CardPaymentFormData {
  token: string;
  payment_method_id: string;
  payer?: { identification?: CheckoutPaymentInput["identification"] };
}

interface BrickCallbacks {
  onReady: () => void;
  onError: () => void;
  onSubmit: (form: CardPaymentFormData) => Promise<void>;
}

interface BrickController {
  unmount: () => void;
}

type MercadoPagoConstructor = new (publicKey: string, options: { locale: "pt-BR" }) => {
  bricks: () => {
    create: (
      name: "cardPayment",
      containerId: string,
      settings: {
        initialization: { amount: number; payer: CheckoutConfiguration["payer"] };
        customization: { paymentMethods: { maxInstallments: number } };
        callbacks: BrickCallbacks;
      },
    ) => Promise<BrickController>;
  };
};

const sdkUrl = "https://sdk.mercadopago.com/js/v2";
let sdkLoading: Promise<MercadoPagoConstructor> | undefined;

function getMercadoPago() {
  return (window as Window & { MercadoPago?: MercadoPagoConstructor }).MercadoPago;
}

function loadMercadoPago(): Promise<MercadoPagoConstructor> {
  const loaded = getMercadoPago();
  if (loaded) return Promise.resolve(loaded);
  sdkLoading ??= new Promise<MercadoPagoConstructor>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = sdkUrl;
    script.async = true;
    const fail = () => {
      script.remove();
      reject(new Error("Não foi possível carregar o Mercado Pago."));
    };
    script.onload = () => {
      const constructor = getMercadoPago();
      if (constructor) resolve(constructor);
      else fail();
    };
    script.onerror = fail;
    document.head.append(script);
  }).catch((error: unknown) => {
    sdkLoading = undefined;
    throw error;
  });
  return sdkLoading;
}

export async function mountCardPaymentBrick(
  container: HTMLElement,
  configuration: CheckoutConfiguration,
  amount: string,
  onSubmit: (payment: CheckoutPaymentInput) => Promise<void>,
  onReady: () => void,
  onError: () => void,
): Promise<BrickController | undefined> {
  const MercadoPago = await loadMercadoPago();
  if (!container.isConnected) return;
  const builder = new MercadoPago(configuration.publicKey, { locale: "pt-BR" }).bricks();
  return builder.create("cardPayment", container.id, {
    initialization: { amount: Number(amount), payer: { email: configuration.payer.email } },
    customization: { paymentMethods: { maxInstallments: 1 } },
    callbacks: {
      onReady,
      onError,
      async onSubmit(form) {
        const identification = form.payer?.identification;
        if (!identification?.type || !identification.number) {
          throw new Error("Preencha a identificação do pagador.");
        }
        await onSubmit({
          token: form.token,
          paymentMethodId: form.payment_method_id,
          identification: { type: identification.type, number: identification.number },
        });
      },
    },
  });
}
