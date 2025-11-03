class ApplySelfEffects5e {
  static MODULE_NAME = "apply-self-effects-5e";
  static MODULE_TITLE = "Apply Self Effects DnD5e";

  static log(...args) {
    if (game.modules.get('_dev-mode')?.api?.getPackageDebugValue(this.MODULE_NAME)) {
      console.log(this.MODULE_TITLE, '|', ...args);
    }
  }

  /**
   * A hook event that fires when an activity is activated.
   * @function dnd5e.postUseActivity
   * @memberof hookEvents
   * @param {Activity} activity                     Activity being activated.
   * @param {ActivityUseConfiguration} usageConfig  Configuration data for the activation.
   * @param {ActivityUsageResults} results          Final details on the activation.
   * @returns {boolean}  Explicitly return `false` to prevent any subsequent actions from being triggered.
   */
  static handleUseItem = async (activity, usageConfig, results) => {
    if ((activity?.target?.affects?.type !== 'self' && activity?.range?.units !== 'self') || !activity.effects.length) {
      return;
    }

    const actor = activity.actor;
    const item = activity.item;

    // Skip non character actors. NPC can use multiple tokens and require application by select
    if (!(actor instanceof Actor) || actor.type !== 'character' || !(item instanceof Item)) {
      return;
    }

    this.log('apply this to the parent', activity, actor);

    let existingDisabledEffects = actor.effects?.filter((effect) => {
      const isFromThisItem = effect.origin === item.uuid;
      const isTemporary = effect.isTemporary;

      return isFromThisItem && isTemporary;
    }) || [];

    // if there are any temporary effects from this item on the parent actor which are disabled, enable those and do nothing else
    if (existingDisabledEffects.length) {
      // enable any effects currently disabled which we would otherwise create
      const actorEffectUpdates = existingDisabledEffects
        .map((effect) => {
          return {
            _id: effect.id,
            disabled: false,
          }
        });

      await actor.updateEmbeddedDocuments('ActiveEffect', actorEffectUpdates);
      return;
    }

    // try to find effect on the item itself
    existingDisabledEffects = item.effects?.filter((effect) => {
      const isFromThisItem = effect.origin === item.uuid;
      const isTemporary = effect.isTemporary;

      return isFromThisItem && isTemporary;
    }) || [];

    if (existingDisabledEffects.length) {
      // enable any effects currently disabled which we would otherwise create
      const itemEffectUpdates = existingDisabledEffects
        .map((effect) => {
          return {
            _id: effect.id,
            disabled: false,
          }
        });

      await item.updateEmbeddedDocuments('ActiveEffect', itemEffectUpdates);
      return;
    }

    // otherwise, create new temporary effects from the item on the parent actor
    const effectsToApply = item.effects.filter((effect) => {
      return effect.isTemporary && !(effect.enabled && effect.transfer)
      // if the effect is enabled and transferred, we assume it already is on the actor
    });

    if (!effectsToApply.length) {
      return;
    }

    const effectsToCreate = effectsToApply
      .map((effect) => ({
        ...effect.toJSON(),
        id: effect.uuid,
        origin: item.uuid,
        disabled: false,
        flags: {
          core: {
            statusId: effect.uuid, // fake status id for temp-effects-as-statuses
          },
          [ApplySelfEffects5e.MODULE_NAME]: {
            sourceId: effect.uuid
          }
        }
      }));

    this.log('applySelfEffect', {
      creating: effectsToCreate
    });

    await actor.createEmbeddedDocuments('ActiveEffect', effectsToCreate);
    return;
  }
}

Hooks.on("ready", async () => {
  console.log(`${ApplySelfEffects5e.MODULE_NAME} | Initializing ${ApplySelfEffects5e.MODULE_TITLE}`);

  // initialize item hooks
  Hooks.on('dnd5e.postUseActivity', ApplySelfEffects5e.handleUseItem);
});

Hooks.once('devModeReady', ({ registerPackageDebugFlag }) => {
  registerPackageDebugFlag(ApplySelfEffects5e.MODULE_NAME);
});
