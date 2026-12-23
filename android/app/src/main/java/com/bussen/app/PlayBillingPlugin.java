package com.bussen.app;

import android.app.Activity;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryProductDetailsResult;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Collections;
import java.util.List;

@CapacitorPlugin(name = "PlayBilling")
public class PlayBillingPlugin extends Plugin implements PurchasesUpdatedListener {
    private static final String DEFAULT_PRODUCT_ID = "no_more_ads_pass";

    private BillingClient billingClient;
    private PluginCall pendingPurchaseCall;
    private String pendingProductId;

    @Override
    public void load() {
        super.load();
        initBillingClient();
    }

    private synchronized void initBillingClient() {
        if (billingClient != null) return;
        PendingPurchasesParams pendingParams = PendingPurchasesParams.newBuilder()
            .enableOneTimeProducts()
            .build();
        billingClient = BillingClient.newBuilder(getContext())
            .setListener(this)
            .enableAutoServiceReconnection()
            .enablePendingPurchases(pendingParams)
            .build();
    }

    private void ensureConnected(Runnable onReady, Runnable onError) {
        initBillingClient();
        if (billingClient.isReady()) {
            onReady.run();
            return;
        }
        billingClient.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(@NonNull BillingResult billingResult) {
                if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    onReady.run();
                } else {
                    onError.run();
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
                // Next call will automatically reconnect via ensureConnected
            }
        });
    }

    private QueryProductDetailsParams buildProductParams(String productId) {
        QueryProductDetailsParams.Product product = QueryProductDetailsParams.Product.newBuilder()
            .setProductId(productId)
            .setProductType(BillingClient.ProductType.INAPP)
            .build();
        return QueryProductDetailsParams.newBuilder()
            .setProductList(Collections.singletonList(product))
            .build();
    }

    @PluginMethod
    public void queryProduct(PluginCall call) {
        final String productId = call.getString("productId", DEFAULT_PRODUCT_ID);
        ensureConnected(
            () -> billingClient.queryProductDetailsAsync(
                buildProductParams(productId),
                (billingResult, queryProductDetailsResult) -> {
                    JSObject ret = new JSObject();
                    ret.put("productId", productId);
                    List<ProductDetails> productDetailsList = queryProductDetailsResult != null
                        ? queryProductDetailsResult.getProductDetailsList()
                        : null;
                    if (
                        billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK
                            && productDetailsList != null
                            && !productDetailsList.isEmpty()
                    ) {
                        ProductDetails details = productDetailsList.get(0);
                        ProductDetails.OneTimePurchaseOfferDetails offer = details.getOneTimePurchaseOfferDetails();
                        if (offer == null) {
                            List<ProductDetails.OneTimePurchaseOfferDetails> offerList = details.getOneTimePurchaseOfferDetailsList();
                            if (offerList != null && !offerList.isEmpty()) {
                                offer = offerList.get(0);
                            }
                        }
                        ret.put("available", true);
                        ret.put("title", details.getName());
                        ret.put("description", details.getDescription());
                        if (offer != null && offer.getFormattedPrice() != null) {
                            ret.put("formattedPrice", offer.getFormattedPrice());
                        }
                    } else {
                        ret.put("available", false);
                    }
                    call.resolve(ret);
                }
            ),
            () -> {
                JSObject ret = new JSObject();
                ret.put("productId", productId);
                ret.put("available", false);
                call.resolve(ret);
            }
        );
    }

    @PluginMethod
    public void queryEntitlement(PluginCall call) {
        final String productId = call.getString("productId", DEFAULT_PRODUCT_ID);
        ensureConnected(
            () -> {
                QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
                    .setProductType(BillingClient.ProductType.INAPP)
                    .build();
                billingClient.queryPurchasesAsync(params, (billingResult, purchases) -> {
                    JSObject ret = new JSObject();
                    if (billingResult.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                        ret.put("owned", false);
                        ret.put("verified", false);
                        call.resolve(ret);
                        return;
                    }

                    Purchase ownedPurchase = null;
                    if (purchases != null) {
                        for (Purchase purchase : purchases) {
                            if (
                                purchase.getProducts().contains(productId)
                                    && purchase.getPurchaseState() == Purchase.PurchaseState.PURCHASED
                            ) {
                                ownedPurchase = purchase;
                                break;
                            }
                        }
                    }

                    if (ownedPurchase == null) {
                        ret.put("owned", false);
                        ret.put("verified", true);
                        call.resolve(ret);
                        return;
                    }

                    if (!ownedPurchase.isAcknowledged()) {
                        AcknowledgePurchaseParams ackParams = AcknowledgePurchaseParams.newBuilder()
                            .setPurchaseToken(ownedPurchase.getPurchaseToken())
                            .build();
                        billingClient.acknowledgePurchase(ackParams, ackResult -> {
                            ret.put("owned", true);
                            ret.put("verified", true);
                            ret.put("acknowledged", ackResult.getResponseCode() == BillingClient.BillingResponseCode.OK);
                            call.resolve(ret);
                        });
                    } else {
                        ret.put("owned", true);
                        ret.put("verified", true);
                        ret.put("acknowledged", true);
                        call.resolve(ret);
                    }
                });
            },
            () -> {
                JSObject ret = new JSObject();
                ret.put("owned", false);
                ret.put("verified", false);
                call.resolve(ret);
            }
        );
    }

    @PluginMethod
    public void purchaseProduct(PluginCall call) {
        final String productId = call.getString("productId", DEFAULT_PRODUCT_ID);
        if (pendingPurchaseCall != null) {
            JSObject busy = new JSObject();
            busy.put("purchased", false);
            busy.put("status", "busy");
            call.resolve(busy);
            return;
        }

        final Activity activity = getActivity();
        if (activity == null) {
            JSObject ret = new JSObject();
            ret.put("purchased", false);
            ret.put("status", "error");
            ret.put("message", "Activity unavailable");
            call.resolve(ret);
            return;
        }

        ensureConnected(
            () -> billingClient.queryProductDetailsAsync(
                buildProductParams(productId),
                (billingResult, queryProductDetailsResult) -> {
                    List<ProductDetails> productDetailsList = queryProductDetailsResult != null
                        ? queryProductDetailsResult.getProductDetailsList()
                        : null;
                    if (
                        billingResult.getResponseCode() != BillingClient.BillingResponseCode.OK
                            || productDetailsList == null
                            || productDetailsList.isEmpty()
                    ) {
                        JSObject ret = new JSObject();
                        ret.put("purchased", false);
                        ret.put("status", "unavailable");
                        ret.put("message", billingResult.getDebugMessage());
                        call.resolve(ret);
                        return;
                    }

                    ProductDetails productDetails = productDetailsList.get(0);
                    BillingFlowParams.ProductDetailsParams.Builder detailsParamsBuilder =
                        BillingFlowParams.ProductDetailsParams.newBuilder()
                            .setProductDetails(productDetails);
                    ProductDetails.OneTimePurchaseOfferDetails offer = productDetails.getOneTimePurchaseOfferDetails();
                    if (offer != null && offer.getOfferToken() != null && !offer.getOfferToken().isEmpty()) {
                        detailsParamsBuilder.setOfferToken(offer.getOfferToken());
                    }
                    BillingFlowParams flowParams = BillingFlowParams.newBuilder()
                        .setProductDetailsParamsList(Collections.singletonList(detailsParamsBuilder.build()))
                        .build();

                    pendingPurchaseCall = call;
                    pendingProductId = productId;

                    activity.runOnUiThread(() -> {
                        BillingResult launchResult = billingClient.launchBillingFlow(activity, flowParams);
                        if (launchResult.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                            PluginCall activeCall = pendingPurchaseCall;
                            pendingPurchaseCall = null;
                            pendingProductId = null;
                            if (activeCall != null) {
                                JSObject ret = new JSObject();
                                if (launchResult.getResponseCode() == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
                                    ret.put("purchased", true);
                                    ret.put("status", "already_owned");
                                } else {
                                    ret.put("purchased", false);
                                    ret.put("status", "error");
                                    ret.put("message", launchResult.getDebugMessage());
                                }
                                activeCall.resolve(ret);
                            }
                        }
                    });
                }
            ),
            () -> {
                JSObject ret = new JSObject();
                ret.put("purchased", false);
                ret.put("status", "error");
                ret.put("message", "Billing service unavailable");
                call.resolve(ret);
            }
        );
    }

    @Override
    public void onPurchasesUpdated(@NonNull BillingResult billingResult, @Nullable List<Purchase> purchases) {
        final PluginCall call = pendingPurchaseCall;
        final String targetProductId = pendingProductId != null ? pendingProductId : DEFAULT_PRODUCT_ID;
        pendingPurchaseCall = null;
        pendingProductId = null;

        int code = billingResult.getResponseCode();
        if (code == BillingClient.BillingResponseCode.OK && purchases != null) {
            Purchase matched = null;
            for (Purchase p : purchases) {
                if (p.getProducts().contains(targetProductId)) {
                    matched = p;
                    break;
                }
            }

            if (matched == null) {
                if (call != null) {
                    JSObject ret = new JSObject();
                    ret.put("purchased", false);
                    ret.put("status", "error");
                    call.resolve(ret);
                }
                return;
            }

            if (matched.getPurchaseState() == Purchase.PurchaseState.PENDING) {
                if (call != null) {
                    JSObject ret = new JSObject();
                    ret.put("purchased", false);
                    ret.put("status", "pending");
                    call.resolve(ret);
                }
                return;
            }

            if (matched.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                if (!matched.isAcknowledged()) {
                    AcknowledgePurchaseParams ackParams = AcknowledgePurchaseParams.newBuilder()
                        .setPurchaseToken(matched.getPurchaseToken())
                        .build();
                    billingClient.acknowledgePurchase(ackParams, ackResult -> {
                        if (call != null) {
                            JSObject ret = new JSObject();
                            ret.put("purchased", true);
                            ret.put("status", "purchased");
                            call.resolve(ret);
                        }
                    });
                } else if (call != null) {
                    JSObject ret = new JSObject();
                    ret.put("purchased", true);
                    ret.put("status", "purchased");
                    call.resolve(ret);
                }
                return;
            }
        }

        if (call == null) return;

        JSObject ret = new JSObject();
        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            ret.put("purchased", true);
            ret.put("status", "already_owned");
        } else if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            ret.put("purchased", false);
            ret.put("status", "cancelled");
        } else {
            ret.put("purchased", false);
            ret.put("status", "error");
            ret.put("message", billingResult.getDebugMessage());
        }
        call.resolve(ret);
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        if (billingClient != null) {
            billingClient.endConnection();
            billingClient = null;
        }
    }
}
