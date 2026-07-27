export class ShelfPanel {
  /**
   * @param {HTMLElement} container
   */
  mount(container) {
    this.container = container
    this.onRetrieve = null
    this.container.classList.add('shelf-panel')
    this.container.innerHTML = `
      <div class="shelf-title">Shelf</div>
      <div class="shelf-list" data-shelf-list></div>
      <div class="shelf-hint">Drag object here &amp; release</div>
    `
    this.listEl = this.container.querySelector('[data-shelf-list]')
  }

  /**
   * @param {object[]} items CapturedObject[]
   */
  render(items) {
    if (!this.listEl) return
    this.listEl.innerHTML = ''
    for (const item of items) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'shelf-item'
      btn.title = item.name || item.id.slice(0, 8)
      if (item.thumbnail) {
        const img = document.createElement('img')
        img.src = item.thumbnail
        img.alt = item.name || 'object'
        btn.appendChild(img)
      } else {
        btn.textContent = item.id.slice(0, 6)
      }
      btn.addEventListener('click', () => {
        if (typeof this.onRetrieve === 'function') this.onRetrieve(item.id)
      })
      this.listEl.appendChild(btn)
    }
  }
}
