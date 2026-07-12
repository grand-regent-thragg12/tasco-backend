import { Asset } from '@stellar/stellar-sdk';
import { AssetType } from '@prisma/client';
import { stellarConfig } from '../../config/stellar';

/**
 * Resolves the correct Stellar Asset object for a task/escrow's configured
 * currency, so payment/path-payment operations are built against the right
 * asset (native XLM vs the platform's USDC Soroban token/trustline).
 */
class AssetRouterService {
  resolveAsset(assetType: AssetType): Asset {
    if (assetType === AssetType.XLM) {
      return Asset.native();
    }

    return new Asset('USDC', stellarConfig.usdcContractAddress);
  }

  requiresPathPayment(sourceAsset: AssetType, destinationAsset: AssetType): boolean {
    return sourceAsset !== destinationAsset;
  }
}

export const assetRouterService = new AssetRouterService();
